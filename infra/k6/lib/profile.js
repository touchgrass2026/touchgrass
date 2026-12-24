// Shared load shapes and pass/fail gates for every script in infra/k6.
//
// PROFILE (default load):
//   smoke   1 iteration/s for 10s: proves the script and the API work before a real run.
//   load    ramps up to RATE over RAMP (default 10s), holds it for DURATION (default 30s), ramps down.
//   stress  steps up to 3×RATE to find where latency or errors break; never aborts early.
//   soak    holds RATE for DURATION (default 30m) to surface leaks, pool exhaustion and slow drift.
//
// Every profile fails the run when checks fail (a fast 500 is not a pass), and all but stress also fail when
// the server falls so far behind that k6 drops iterations (an open model would otherwise hide saturation).
// smoke and load abort as soon as more than 5% of requests fail, so a broken build doesn't run for minutes.

const PROFILE = __ENV.PROFILE || 'load';

/**
 * @param {string} name scenario name
 * @param {{ rate: number, vus: number, maxVus?: number }} shape target iterations/s and VUs
 * @param {Record<string, string[]>} slos script-specific thresholds (latency trends, invariants)
 */
export function options(name, shape, slos) {
  const { rate, vus } = shape;
  const maxVUs = shape.maxVus || vus;
  const ramp = __ENV.RAMP || '10s';
  const hold = __ENV.DURATION || (PROFILE === 'soak' ? '30m' : '30s');
  const scenarios = {
    smoke: {
      executor: 'constant-arrival-rate',
      rate: 1,
      timeUnit: '1s',
      duration: '10s',
      preAllocatedVUs: Math.min(vus, 2),
      maxVUs: Math.min(maxVUs, 2),
    },
    load: {
      executor: 'ramping-arrival-rate',
      startRate: Math.max(1, Math.ceil(rate / 10)),
      timeUnit: '1s',
      preAllocatedVUs: vus,
      maxVUs,
      stages: [
        { target: rate, duration: ramp },
        { target: rate, duration: hold },
        { target: 0, duration: '5s' },
      ],
    },
    stress: {
      executor: 'ramping-arrival-rate',
      startRate: Math.max(1, Math.ceil(rate / 10)),
      timeUnit: '1s',
      preAllocatedVUs: vus,
      // Room for slow responses at 3× the rate (VUs share signed-in members round-robin).
      maxVUs: maxVUs * 3,
      stages: [
        { target: rate, duration: ramp },
        { target: rate * 2, duration: hold },
        { target: rate * 3, duration: hold },
        { target: 0, duration: '10s' },
      ],
    },
    soak: {
      executor: 'constant-arrival-rate',
      rate,
      timeUnit: '1s',
      duration: hold,
      preAllocatedVUs: vus,
      maxVUs,
    },
  };
  const scenario = scenarios[PROFILE];
  if (!scenario) throw new Error(`Unknown PROFILE ${PROFILE} (smoke, load, stress or soak)`);
  const abort = PROFILE === 'smoke' || PROFILE === 'load';
  const thresholds = {
    http_req_failed: [
      'rate<0.01',
      ...(abort ? [{ threshold: 'rate<0.05', abortOnFail: true, delayAbortEval: '10s' }] : []),
    ],
    checks: ['rate>0.99'],
    ...(PROFILE === 'stress' ? {} : { dropped_iterations: [`rate<${Math.max(0.1, rate / 100)}`] }),
    ...slos,
  };
  return {
    scenarios: { [name]: scenario },
    thresholds,
    summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
  };
}
