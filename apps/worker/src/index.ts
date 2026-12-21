import { logInfo } from '@saasflix/telemetry';
import { closeRedisConnection, startDomainEventWorker } from '@saasflix/runtime';

function main(): void {
  const worker = startDomainEventWorker();

  async function shutdown(signal: string): Promise<void> {
    logInfo('worker_shutdown_started', { domain: signal });
    await worker.close();
    await closeRedisConnection();
    logInfo('worker_shutdown_completed', { domain: signal });
  }

  process.once('SIGTERM', () => {
    void shutdown('SIGTERM').then(() => process.exit(0));
  });

  process.once('SIGINT', () => {
    void shutdown('SIGINT').then(() => process.exit(0));
  });
}

try {
  main();
} catch (error: unknown) {
  const message = error instanceof Error ? error.message : 'unknown worker startup failure';
  logInfo('worker_startup_failed', { domain: message });
  process.exit(1);
}
