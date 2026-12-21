import { Pool, type QueryResultRow } from 'pg';

import { parseEnv, type RuntimeEnv } from '@saasflix/config';

interface RuntimeGlobal {
  __saasflixPostgresPool: Pool | undefined;
}

const runtimeGlobal = globalThis as typeof globalThis & RuntimeGlobal;

export function createPostgresPool(config: RuntimeEnv = parseEnv(process.env)): Pool {
  return new Pool({
    connectionString: config.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000
  });
}

export function getPostgresPool(config: RuntimeEnv = parseEnv(process.env)): Pool {
  runtimeGlobal.__saasflixPostgresPool ??= createPostgresPool(config);
  return runtimeGlobal.__saasflixPostgresPool;
}

export async function queryOne<T extends QueryResultRow>(sql: string, values: readonly unknown[] = []): Promise<T | null> {
  const result = await getPostgresPool().query<T>(sql, [...values]);
  return result.rows.at(0) ?? null;
}

export async function closePostgresPool(): Promise<void> {
  if (runtimeGlobal.__saasflixPostgresPool !== undefined) {
    await runtimeGlobal.__saasflixPostgresPool.end();
    runtimeGlobal.__saasflixPostgresPool = undefined;
  }
}
