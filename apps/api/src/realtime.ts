import 'reflect-metadata';
import { initTelemetry } from './infra/telemetry/telemetry.js';
import { loadEnv } from './config/env.js';

initTelemetry('realtime');
const env = loadEnv();
// Loaded after initTelemetry so Sentry can instrument http, Postgres, Redis and pino (ES modules are only
// hooked when imported after Sentry.init).
const { createRealtimeApp } = await import('./realtime/bootstrap-realtime.js');
const app = await createRealtimeApp(env);
await app.listen(env.REALTIME_PORT, '0.0.0.0');
