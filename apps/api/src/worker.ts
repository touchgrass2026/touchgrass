import 'reflect-metadata';
import { initTelemetry } from './infra/telemetry/telemetry.js';
import { loadEnv } from './config/env.js';

initTelemetry('worker');
const env = loadEnv();
// Loaded after initTelemetry so Sentry can instrument http, Postgres, Redis and pino (ES modules are only
// hooked when imported after Sentry.init).
const [{ NestFactory }, { Logger }, { WorkerModule }] = await Promise.all([
  import('@nestjs/core'),
  import('nestjs-pino'),
  import('./worker/worker.module.js'),
]);
const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(env), {
  bufferLogs: true,
});
app.useLogger(app.get(Logger));
app.enableShutdownHooks();
