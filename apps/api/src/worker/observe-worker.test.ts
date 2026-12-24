import { EventEmitter } from 'node:events';
import type { Job, Worker } from 'bullmq';
import { Logger } from '@nestjs/common';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const { reportError } = vi.hoisted(() => ({ reportError: vi.fn() }));
vi.mock('../infra/telemetry/telemetry.js', () => ({ reportError }));

const { observeWorker, SCHEDULED_CONCURRENCY, SCHEDULED_JOB_OPTS } =
  await import('./worker.module.js');

const job = (attemptsMade: number, attempts: number | undefined): Job =>
  ({ id: 'j1', name: 'payments.expire-holds', attemptsMade, opts: { attempts } }) as Job;

describe('observeWorker', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });
  beforeEach(() => {
    reportError.mockReset();
  });

  it('keeps a consumer error from crashing the process and reports it', () => {
    const w = new EventEmitter();
    observeWorker(w as unknown as Worker, 'scheduled');
    // Without a listener, emitting 'error' would throw.
    expect(() => w.emit('error', new Error('ECONNRESET'))).not.toThrow();
    expect(reportError).toHaveBeenCalledWith(expect.any(Error), {
      source: 'queue:scheduled',
      fingerprint: ['queue-consumer', 'scheduled'],
    });
  });

  it('only reports a job once it has used its last attempt (dead-lettered)', () => {
    const w = new EventEmitter();
    observeWorker(w as unknown as Worker, 'domain-events');
    w.emit('failed', job(1, 5), new Error('transient'));
    w.emit('failed', job(4, 5), new Error('transient'));
    expect(reportError).not.toHaveBeenCalled();
    w.emit('failed', job(5, 5), new Error('gave up'));
    expect(reportError).toHaveBeenCalledTimes(1);
    expect(reportError.mock.calls[0]?.[1]).toMatchObject({
      source: 'queue:domain-events',
      extra: { jobId: 'j1', jobName: 'payments.expire-holds', attempts: 5 },
      fingerprint: ['queue-dead-letter', 'domain-events', 'payments.expire-holds'],
    });
    // A job without retries, or one BullMQ could not hand back, is final on its first failure.
    w.emit('failed', job(1, undefined), new Error('once'));
    w.emit('failed', undefined, new Error('no job'));
    expect(reportError).toHaveBeenCalledTimes(3);
  });

  it('scheduled jobs retry a few times and run side by side (each locked against itself)', () => {
    expect(SCHEDULED_JOB_OPTS.attempts).toBeGreaterThan(1);
    expect(SCHEDULED_CONCURRENCY).toBeGreaterThan(1);
  });
});
