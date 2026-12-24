import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import pg from 'pg';
import { uuidv7 } from 'uuidv7';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DB, type Database } from '../src/infra/database/database.module.js';
import { OutboxRelay } from '../src/infra/outbox/outbox.relay.js';
import { OutboxService } from '../src/infra/outbox/outbox.service.js';
import { QUEUES } from '../src/infra/queue/queues.js';
import { DomainEventBus, type DomainEventJob, handledKey } from '../src/worker/domain-event-bus.js';
import { jobLockKey, ScheduledJobs } from '../src/worker/scheduled-jobs.js';
import { WorkerModule } from '../src/worker/worker.module.js';
import { integrationEnv } from './helpers.js';

describe('transactional outbox → BullMQ → domain event handlers', () => {
  const env = integrationEnv();
  let ctx: INestApplicationContext;
  let db: Database;
  let pool: pg.Pool;
  let redis: Redis;
  let queue: Queue;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 2 });
    redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    queue = new Queue(QUEUES.domainEvents, { connection: redis });
    await queue.obliterate({ force: true });
    await pool.query('DELETE FROM outbox_events');
    ctx = await NestFactory.createApplicationContext(
      WorkerModule.forRoot(env, { autostart: false }),
      { logger: false },
    );
    db = ctx.get<Database>(DB);
  });
  afterAll(async () => {
    await ctx.close();
    await queue.close();
    await redis.quit();
    await pool.end();
  });

  const unpublished = async (): Promise<number> =>
    Number(
      (
        await pool.query<{ n: string }>(
          'SELECT count(*) AS n FROM outbox_events WHERE published_at IS NULL',
        )
      ).rows[0]?.n,
    );

  it('writes events only when the surrounding transaction commits', async () => {
    const outbox = ctx.get(OutboxService);
    await expect(
      db.transaction(async (tx) => {
        await outbox.add(tx, {
          aggregateType: 'event',
          aggregateId: uuidv7(),
          type: 'rsvp.created',
          payload: { n: 1 },
        });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await unpublished()).toBe(0);

    await db.transaction(async (tx) => {
      await outbox.add(tx, {
        aggregateType: 'event',
        aggregateId: uuidv7(),
        type: 'rsvp.created',
        payload: { n: 2 },
      });
    });
    expect(await unpublished()).toBe(1);
  });

  it('relays each event exactly once even with concurrent relays', async () => {
    const outbox = ctx.get(OutboxService);
    await db.transaction(async (tx) => {
      for (let i = 0; i < 40; i += 1) {
        await outbox.add(tx, {
          aggregateType: 'event',
          aggregateId: uuidv7(),
          type: 'checkin.recorded',
          payload: { i },
        });
      }
    });
    const relay = ctx.get(OutboxRelay);
    const counts = await Promise.all([
      relay.relayBatch(15),
      relay.relayBatch(15),
      relay.relayBatch(15),
      relay.relayBatch(15),
    ]);
    let total = counts.reduce((a, b) => a + b, 0);
    while ((await unpublished()) > 0) total += await relay.relayBatch(50);
    expect(total).toBe(41);
    expect(await queue.getJobCountByTypes('waiting', 'delayed', 'active', 'prioritized')).toBe(41);
    expect(await relay.relayBatch()).toBe(0);
  });

  it('dispatches to subscribed handlers and surfaces handler failures for retry', async () => {
    const bus = ctx.get(DomainEventBus);
    const seen: DomainEventJob[] = [];
    bus.subscribe('checkin.recorded', 'test-collector', (e) => {
      seen.push(e);
      return Promise.resolve();
    });
    expect(() => {
      bus.subscribe('checkin.recorded', 'test-collector', () => Promise.resolve());
    }).toThrow(/already subscribed/);
    const job = (await queue.getJobs(['waiting'], 0, 0))[0];
    expect(await bus.dispatch(job?.data)).toBe(1);
    expect(seen[0]?.type).toBe('checkin.recorded');
    expect(bus.subscribedTypes()).toContain('checkin.recorded');

    bus.subscribe('*', 'flaky', () => Promise.reject(new Error('boom')));
    await expect(bus.dispatch(job?.data)).rejects.toThrow(/1 handler\(s\) failed/);
    await expect(bus.dispatch({ nonsense: true })).rejects.toThrow();
  });

  it('a retried event re-runs only the handlers that failed (no double notifications)', async () => {
    const bus = ctx.get(DomainEventBus);
    const calls = { notify: 0, flaky: 0 };
    let flakyFails = true;
    bus.subscribe('retry.probe', 'notify', () => {
      calls.notify += 1;
      return Promise.resolve();
    });
    bus.subscribe('retry.probe', 'flaky-once', () => {
      calls.flaky += 1;
      return flakyFails ? Promise.reject(new Error('transient')) : Promise.resolve();
    });
    const event = {
      eventId: uuidv7(),
      aggregateType: 'probe',
      aggregateId: uuidv7(),
      type: 'retry.probe',
      payload: {},
      occurredAt: new Date().toISOString(),
    };
    await expect(bus.dispatch(event)).rejects.toThrow(/2 handler\(s\) failed/);
    flakyFails = false;
    // The '*' handler from the previous test still fails; only it and the flaky one run again.
    await expect(bus.dispatch(event)).rejects.toThrow(/1 handler\(s\) failed/);
    expect(calls).toEqual({ notify: 1, flaky: 2 });
    const done = await redis.smembers(handledKey(event.eventId));
    expect(done.sort()).toEqual(['retry.probe|flaky-once', 'retry.probe|notify']);
    expect(await redis.ttl(handledKey(event.eventId))).toBeGreaterThan(0);
    // Without Redis (unit tests), every handler runs every time.
    const plain = new DomainEventBus();
    let n = 0;
    plain.subscribe('retry.probe', 'count', () => {
      n += 1;
      return Promise.resolve();
    });
    await plain.dispatch(event);
    await plain.dispatch(event);
    expect(n).toBe(2);
  });

  it('purges published rows past retention by primary key, never unpublished ones', async () => {
    const relay = ctx.get(OutboxRelay);
    await pool.query('DELETE FROM outbox_events');
    const day = 86_400_000;
    const now = Date.now();
    const ids = {
      oldPublished: uuidv7Of(now - 10 * day),
      oldUnpublished: uuidv7Of(now - 10 * day),
      recentPublished: uuidv7Of(now - 1 * day),
    };
    for (const [key, id] of Object.entries(ids))
      await pool.query(
        `INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload, published_at)
         VALUES ($1, 'probe', $1, 'purge.probe', '{}', $2)`,
        [id, key === 'oldUnpublished' ? null : new Date()],
      );
    // The relay's lag is the age of the oldest unpublished event.
    const lag = await relay.lagMs(new Date(now));
    expect(lag).toBeGreaterThanOrEqual(0);
    expect(lag).toBeLessThan(60_000);
    expect(await relay.purgePublished(new Date(now))).toBe(1);
    const { rows } = await pool.query<{ id: string }>('SELECT id FROM outbox_events ORDER BY id');
    expect(rows.map((r) => r.id).sort()).toEqual([ids.oldUnpublished, ids.recentPublished].sort());
    expect(await relay.purgePublished(new Date(now))).toBe(0);
    await pool.query('DELETE FROM outbox_events');
    expect(await relay.lagMs()).toBe(0);
  });

  it('a scheduled job never runs twice at once; the lock is freed afterwards, even on failure', async () => {
    const jobs = ctx.get(ScheduledJobs);
    const id = 'outbox.purge-published';
    await redis.del(jobLockKey(id));
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let runs = 0;
    const real = jobs.definitions.bind(jobs);
    jobs.definitions = () =>
      real().map((j) =>
        j.id === id
          ? {
              ...j,
              run: async () => {
                runs += 1;
                await gate;
                if (runs === 1) return 7;
                throw new Error('boom');
              },
            }
          : j,
      );
    try {
      const first = jobs.run(id);
      await expect.poll(() => redis.exists(jobLockKey(id))).toBe(1);
      expect(await jobs.run(id)).toBe(0);
      release();
      expect(await first).toBe(7);
      expect(runs).toBe(1);
      expect(await redis.exists(jobLockKey(id))).toBe(0);
      await expect(jobs.run(id)).rejects.toThrow('boom');
      expect(await redis.exists(jobLockKey(id))).toBe(0);
      await expect(jobs.run('no.such-job')).rejects.toThrow(/Unknown scheduled job/);
      // The contact-hash retention job is scheduled daily and is safe to run repeatedly.
      expect(real().find((j) => j.id === 'contacts.purge-expired')?.pattern).toBe('37 4 * * *');
      expect(await jobs.run('contacts.purge-expired')).toBeGreaterThanOrEqual(0);
      expect(await jobs.run('contacts.purge-expired')).toBe(0);
    } finally {
      jobs.definitions = real;
    }
  });
});

/** A UUID v7 whose timestamp is `ms` (random tail), like uuidv7() would have produced then. */
function uuidv7Of(ms: number): string {
  const hex = ms.toString(16).padStart(12, '0');
  const tail = uuidv7().slice(14);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${tail}`;
}

describe('worker process wiring', () => {
  it('autostarts the relay and a consumer that processes outbox events end to end', async () => {
    const env = integrationEnv();
    const ctx = await NestFactory.createApplicationContext(
      WorkerModule.forRoot(env, { autostart: true }),
      { logger: false },
    );
    const bus = ctx.get(DomainEventBus);
    const received = new Promise<DomainEventJob>((resolve) => {
      bus.subscribe('e2e.ping', 'e2e', (e) => {
        resolve(e);
        return Promise.resolve();
      });
    });
    const id = uuidv7();
    await ctx.get<Database>(DB).transaction(async (tx) => {
      await ctx.get(OutboxService).add(tx, {
        aggregateType: 'probe',
        aggregateId: id,
        type: 'e2e.ping',
        payload: { ok: true },
      });
    });
    const event = await received;
    expect(event).toMatchObject({ aggregateId: id, payload: { ok: true } });
    await ctx.close();
  });
});
