import Redis from 'ioredis';

import { parseEnv, type RuntimeEnv } from '@saasflix/config';

interface RuntimeGlobal {
  __saasflixRedis: Redis | undefined;
}

const runtimeGlobal = globalThis as typeof globalThis & RuntimeGlobal;

export function createRedisConnection(config: RuntimeEnv = parseEnv(process.env)): Redis {
  return new Redis(config.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true
  });
}

export function getRedisConnection(config: RuntimeEnv = parseEnv(process.env)): Redis {
  runtimeGlobal.__saasflixRedis ??= createRedisConnection(config);
  return runtimeGlobal.__saasflixRedis;
}

export async function closeRedisConnection(): Promise<void> {
  if (runtimeGlobal.__saasflixRedis !== undefined) {
    await runtimeGlobal.__saasflixRedis.quit();
    runtimeGlobal.__saasflixRedis = undefined;
  }
}
