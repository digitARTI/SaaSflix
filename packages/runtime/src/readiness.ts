import { parseStagingEnv, type RuntimeEnv } from '@saasflix/config';

import { getPostgresPool } from './db';
import { getDomainEventQueue } from './queue';
import { getRedisConnection } from './redis';

export type DependencyStatus = 'ok' | 'failed';

export interface DependencyCheck {
  readonly name: 'config' | 'postgres' | 'redis' | 'queue' | 'search' | 'storage' | 'otel';
  readonly status: DependencyStatus;
  readonly latencyMs: number;
  readonly message?: string;
}

export interface ReadinessResult {
  readonly status: 'ready' | 'not_ready';
  readonly surface: 'web' | 'admin' | 'worker';
  readonly checkedAt: string;
  readonly dependencies: readonly DependencyCheck[];
}

export function summarizeReadiness(
  surface: ReadinessResult['surface'],
  dependencies: readonly DependencyCheck[],
  checkedAt = new Date().toISOString()
): ReadinessResult {
  return {
    status: dependencies.every((dependency) => dependency.status === 'ok') ? 'ready' : 'not_ready',
    surface,
    checkedAt,
    dependencies
  };
}

async function withTimeout(url: string, init: RequestInit = {}, timeoutMs = 3_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function timedCheck(name: DependencyCheck['name'], check: () => Promise<void> | void): Promise<DependencyCheck> {
  const startedAt = Date.now();

  try {
    await check();
    return { name, status: 'ok', latencyMs: Date.now() - startedAt };
  } catch (error) {
    return {
      name,
      status: 'failed',
      latencyMs: Date.now() - startedAt,
      message: error instanceof Error ? error.message : 'unknown readiness failure'
    };
  }
}

export async function checkReadiness(surface: ReadinessResult['surface'], config?: RuntimeEnv): Promise<ReadinessResult> {
  let activeConfig: RuntimeEnv | null = config ?? null;

  const configCheck = await timedCheck('config', () => {
    activeConfig ??= parseStagingEnv(process.env);
  });

  if (activeConfig === null) {
    return summarizeReadiness(surface, [configCheck]);
  }

  const runtimeConfig = activeConfig;
  const dependencyChecks = await Promise.all([
    timedCheck('postgres', async () => {
      await getPostgresPool(runtimeConfig).query('SELECT 1');
    }),
    timedCheck('redis', async () => {
      const response = await getRedisConnection(runtimeConfig).ping();
      if (response !== 'PONG') {
        throw new Error('Redis did not respond with PONG.');
      }
    }),
    timedCheck('queue', async () => {
      await getDomainEventQueue(runtimeConfig).getJobCounts('waiting', 'active', 'failed', 'completed');
    }),
    timedCheck('search', async () => {
      const response = await withTimeout(`${runtimeConfig.MEILISEARCH_URL.replace(/\/$/, '')}/health`, {
        headers: { Authorization: `Bearer ${runtimeConfig.MEILISEARCH_API_KEY}` }
      });
      if (!response.ok) {
        throw new Error(`Search health returned HTTP ${response.status}.`);
      }
    }),
    timedCheck('storage', async () => {
      const response = await withTimeout(`${runtimeConfig.S3_ENDPOINT.replace(/\/$/, '')}/minio/health/live`);
      if (!response.ok) {
        throw new Error(`Storage health returned HTTP ${response.status}.`);
      }
    }),
    timedCheck('otel', async () => {
      if (runtimeConfig.OTEL_EXPORTER_OTLP_ENDPOINT === undefined) {
        throw new Error('OTEL_EXPORTER_OTLP_ENDPOINT is required.');
      }

      const response = await withTimeout(runtimeConfig.OTEL_EXPORTER_OTLP_ENDPOINT, { method: 'GET' });
      if (response.status >= 500) {
        throw new Error(`OTEL endpoint returned HTTP ${response.status}.`);
      }
    })
  ]);

  return summarizeReadiness(surface, [configCheck, ...dependencyChecks]);
}
