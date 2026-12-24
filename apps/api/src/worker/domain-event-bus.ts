import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { REDIS } from '../infra/redis/redis.module.js';

/** How long the bus remembers which handlers already succeeded for an event (longer than any retry chain). */
export const HANDLED_TTL_S = 7 * 24 * 3600;
export const handledKey = (eventId: string): string => `evt:handled:${eventId}`;

export const DomainEventJob = z.object({
  eventId: z.uuid(),
  aggregateType: z.string(),
  aggregateId: z.uuid(),
  type: z.string(),
  payload: z.record(z.string(), z.unknown()),
  occurredAt: z.iso.datetime(),
});
export type DomainEventJob = z.infer<typeof DomainEventJob>;

export type DomainEventHandler = (event: DomainEventJob) => Promise<void>;

/**
 * In-worker dispatch of outbox events to subscribed handlers (badges, notifications, reliability, …).
 * Handlers must be idempotent: BullMQ guarantees at-least-once delivery. With Redis (the worker), the bus also
 * records each handler that succeeded, so when one handler fails and the job is retried, only the failed ones
 * run again: a flaky analytics handler can't make the notification handler push twice.
 */
@Injectable()
export class DomainEventBus {
  private readonly logger = new Logger(DomainEventBus.name);
  private readonly handlers = new Map<string, { name: string; fn: DomainEventHandler }[]>();

  constructor(@Optional() @Inject(REDIS) private readonly redis?: Redis) {}

  private async handled(eventId: string): Promise<Set<string>> {
    if (!this.redis) return new Set();
    try {
      return new Set(await this.redis.smembers(handledKey(eventId)));
    } catch (err) {
      // Without the record every handler runs again, which their own idempotency must tolerate anyway.
      this.logger.warn(`handled-set read failed for ${eventId}: ${String(err)}`);
      return new Set();
    }
  }

  private async markHandled(eventId: string, names: string[]): Promise<void> {
    if (!this.redis || names.length === 0) return;
    try {
      await this.redis
        .multi()
        .sadd(handledKey(eventId), ...names)
        .expire(handledKey(eventId), HANDLED_TTL_S)
        .exec();
    } catch (err) {
      this.logger.warn(`handled-set write failed for ${eventId}: ${String(err)}`);
    }
  }

  subscribe(eventType: string, name: string, fn: DomainEventHandler): void {
    const list = this.handlers.get(eventType) ?? [];
    if (list.some((h) => h.name === name))
      throw new Error(`Handler ${name} already subscribed to ${eventType}`);
    list.push({ name, fn });
    this.handlers.set(eventType, list);
  }

  subscribedTypes(): string[] {
    return [...this.handlers.keys()];
  }

  /** Runs the event's handlers that have not succeeded for it yet; returns how many ran. */
  async dispatch(raw: unknown): Promise<number> {
    const event = DomainEventJob.parse(raw);
    // Names are unique per subscribed type, so the record keys on both.
    const all = [
      ...(this.handlers.get(event.type) ?? []).map((h) => ({
        ...h,
        key: `${event.type}|${h.name}`,
      })),
      ...(this.handlers.get('*') ?? []).map((h) => ({ ...h, key: `*|${h.name}` })),
    ];
    const done = await this.handled(event.eventId);
    const list = all.filter((h) => !done.has(h.key));
    const results = await Promise.allSettled(list.map((h) => h.fn(event)));
    await this.markHandled(
      event.eventId,
      list.flatMap((h, i) => (results[i]?.status === 'fulfilled' ? [h.key] : [])),
    );
    const failures = results.flatMap((r, i) =>
      r.status === 'rejected' ? [{ handler: list[i]?.name, reason: r.reason as unknown }] : [],
    );
    if (failures.length > 0) {
      for (const f of failures)
        this.logger.error(
          `handler ${f.handler ?? '?'} failed for ${event.type}: ${String(f.reason)}`,
        );
      throw new Error(`${failures.length} handler(s) failed for event ${event.eventId}`);
    }
    return list.length;
  }
}
