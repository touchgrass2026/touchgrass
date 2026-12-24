import { Inject, Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';
import { QUEUE_REGISTRY, type QueueRegistry } from '../queue/queue.module.js';
import { QUEUES } from '../queue/queues.js';
import { reportError } from '../telemetry/telemetry.js';

/** Published rows are kept this long (replays, debugging), then deleted by the daily purge. */
export const OUTBOX_RETENTION_MS = 7 * 24 * 3_600_000;
const PURGE_BATCH = 5000;
/** A relay failing this many ticks in a row (~5 s at 250 ms) is reported once per streak. */
const FAILURE_STREAK_REPORT = 20;

/** Smallest UUID v7 for a moment: ids below it were generated earlier (lets a range scan use the primary key). */
export function uuidV7Floor(at: Date): string {
  const hex = Math.max(0, Math.floor(at.getTime())).toString(16).padStart(12, '0');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-7000-8000-000000000000`;
}

interface OutboxRow {
  id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: Date;
}

/**
 * Moves committed outbox rows onto the `domain-events` queue. Safe with many worker replicas:
 * rows are claimed with FOR UPDATE SKIP LOCKED, and the BullMQ jobId equals the outbox id so a
 * crash after enqueue but before marking published cannot create a duplicate job.
 */
@Injectable()
export class OutboxRelay implements OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private failures = 0;

  constructor(
    @Inject(PG_POOL) private readonly pool: pg.Pool,
    @Inject(QUEUE_REGISTRY) private readonly queues: QueueRegistry,
  ) {}

  start(intervalMs = 250): void {
    const tick = (): void => {
      this.relayBatch()
        .then(() => {
          if (this.failures >= FAILURE_STREAK_REPORT)
            this.logger.log(`outbox relay recovered after ${this.failures} failed ticks`);
          this.failures = 0;
        })
        .catch((err: unknown) => {
          this.failures += 1;
          this.logger.error(err instanceof Error ? err.message : String(err));
          // Domain events stay safely in the table, but nothing downstream happens until this recovers.
          if (this.failures === FAILURE_STREAK_REPORT)
            reportError(err, {
              source: 'outbox-relay',
              extra: { consecutiveFailures: this.failures },
              fingerprint: ['outbox-relay-stuck'],
            });
        })
        .finally(() => {
          if (this.running) this.timer = setTimeout(tick, intervalMs);
        });
    };
    this.running = true;
    tick();
  }

  async relayBatch(batchSize = 200): Promise<number> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<OutboxRow>(
        `SELECT id, aggregate_type, aggregate_id, event_type, payload, created_at
           FROM outbox_events WHERE published_at IS NULL
          ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
        [batchSize],
      );
      if (rows.length === 0) {
        await client.query('COMMIT');
        return 0;
      }
      const queue = this.queues.get(QUEUES.domainEvents);
      await queue.addBulk(
        rows.map((r) => ({
          name: r.event_type,
          data: {
            eventId: r.id,
            aggregateType: r.aggregate_type,
            aggregateId: r.aggregate_id,
            type: r.event_type,
            payload: r.payload,
            occurredAt: r.created_at.toISOString(),
          },
          opts: { jobId: r.id },
        })),
      );
      await client.query(
        'UPDATE outbox_events SET published_at = now(), attempts = attempts + 1 WHERE id = ANY($1::uuid[])',
        [rows.map((r) => r.id)],
      );
      await client.query('COMMIT');
      return rows.length;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * How far behind the relay is: the age of the oldest unpublished event (0 when caught up). Cheap (partial
   * index on unpublished rows), for readiness checks and alerting on a stuck worker.
   */
  async lagMs(now: Date = new Date()): Promise<number> {
    const { rows } = await this.pool.query<{ oldest: Date | null }>(
      'SELECT min(created_at) AS oldest FROM outbox_events WHERE published_at IS NULL',
    );
    const oldest = rows[0]?.oldest;
    return oldest ? Math.max(0, now.getTime() - oldest.getTime()) : 0;
  }

  /**
   * Daily: deletes published rows older than the retention window, in batches so no single statement holds
   * locks for long. Ids are UUID v7, so the age filter walks the primary key. Unpublished rows are never touched.
   */
  async purgePublished(now: Date = new Date()): Promise<number> {
    const before = uuidV7Floor(new Date(now.getTime() - OUTBOX_RETENTION_MS));
    let total = 0;
    for (;;) {
      const { rowCount } = await this.pool.query(
        `DELETE FROM outbox_events WHERE id IN (
           SELECT id FROM outbox_events
            WHERE id < $1::uuid AND published_at IS NOT NULL
            LIMIT $2)`,
        [before, PURGE_BATCH],
      );
      total += rowCount ?? 0;
      if ((rowCount ?? 0) < PURGE_BATCH) return total;
    }
  }

  onApplicationShutdown(): void {
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
  }
}
