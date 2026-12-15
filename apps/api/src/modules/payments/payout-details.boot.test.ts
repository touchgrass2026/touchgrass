import { describe, expect, it } from 'vitest';
import type { Env } from '../../config/env.js';
import { PayoutDetailsService } from './payout-details.service.js';

/**
 * Production runs with payments off and no PAYOUT_DETAILS_KEY; the API must still boot (D-236). A regression here
 * took the API deploy down once: the sealer was built in the constructor.
 */
describe('payout details service boot (D-236)', () => {
  const production = { NODE_ENV: 'production', PAYMENTS_PROVIDER: 'disabled' } as unknown as Env;
  const build = (env: Env) =>
    new PayoutDetailsService(
      ...([undefined, env, ...Array<undefined>(7)] as unknown as ConstructorParameters<
        typeof PayoutDetailsService
      >),
    );

  it('is created in production without a payout details key', () => {
    expect(() => build(production)).not.toThrow();
  });

  it('only needs the key when details are sealed or opened', () => {
    const service = build(production) as unknown as { sealer: unknown };
    expect(() => service.sealer).toThrow('PAYOUT_DETAILS_KEY is required in production');
    const withKey = build({
      ...production,
      PAYOUT_DETAILS_KEY: 'k'.repeat(40),
    }) as unknown as {
      sealer: unknown;
    };
    expect(withKey.sealer).toBeTruthy();
  });
});
