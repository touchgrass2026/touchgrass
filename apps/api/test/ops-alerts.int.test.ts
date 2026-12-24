import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_ATTEMPTS, WebhooksService } from '../src/modules/payments/webhooks.service.js';
import { WorkerModule } from '../src/worker/worker.module.js';
import { integrationEnv } from './helpers.js';

const { reportError } = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('../src/infra/telemetry/telemetry.js', () => ({ reportError }));

/** Failures nobody's request sees must reach a person: dead-lettered payment webhooks page through Sentry. */
describe('operational alerts', () => {
  const env = integrationEnv({ STORAGE_PROVIDER: 'memory' });
  let ctx: INestApplicationContext;
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 2 });
    ctx = await NestFactory.createApplicationContext(
      WorkerModule.forRoot(env, { autostart: false }),
      { logger: false },
    );
  });
  afterAll(async () => {
    await ctx.close();
    await pool.end();
  });

  it('a payment webhook that keeps failing is retried until its last attempt, then reported once', async () => {
    const webhooks = ctx.get(WebhooksService);
    const id = `evt_${randomUUID()}`;
    await pool.query(
      `INSERT INTO payment_webhook_events (provider_event_id, type, body, status, attempts, updated_at)
       VALUES ($1, 'payment.captured', '{}', 'failed', $2, now() - interval '1 hour')`,
      [id, MAX_ATTEMPTS - 2],
    );
    const apply = vi
      .spyOn(webhooks as unknown as { apply: () => Promise<boolean> }, 'apply')
      .mockRejectedValue(new Error('gateway mismatch'));
    try {
      await expect(webhooks.process(id)).rejects.toThrow('gateway mismatch');
      expect(reportError).not.toHaveBeenCalled();
      await expect(webhooks.process(id)).rejects.toThrow('gateway mismatch');
      expect(reportError).toHaveBeenCalledTimes(1);
      expect(reportError.mock.calls[0]?.[1]).toMatchObject({
        source: 'payments.webhook',
        extra: { providerEventId: id, type: 'payment.captured', attempts: MAX_ATTEMPTS },
        fingerprint: ['payment-webhook-dead-letter', 'payment.captured'],
      });
      // The sweep leaves exhausted deliveries alone (they need a person), so no repeat alert.
      // An hour on, the row is long past the sweep's staleness window: only the attempt cap keeps it out.
      await webhooks.sweep(new Date(Date.now() + 3_600_000));
      expect(apply).toHaveBeenCalledTimes(2);
      expect(reportError).toHaveBeenCalledTimes(1);
      const { rows } = await pool.query<{ status: string; attempts: number; last_error: string }>(
        'SELECT status, attempts, last_error FROM payment_webhook_events WHERE provider_event_id = $1',
        [id],
      );
      expect(rows[0]).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS });
      expect(rows[0]?.last_error).toMatch(/gateway mismatch/);
    } finally {
      apply.mockRestore();
    }
  });
});
