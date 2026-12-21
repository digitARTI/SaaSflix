import { Queue, Worker, type Job } from 'bullmq';

import { parseEnv, type RuntimeEnv } from '@saasflix/config';
import { domainEventSchema, type DomainEvent } from '@saasflix/contracts';
import { logInfo } from '@saasflix/telemetry';

import { createRedisConnection, getRedisConnection } from './redis';

export const DOMAIN_EVENT_QUEUE_NAME = 'saasflix-domain-events';

export function processedEventKey(eventId: string): string {
  return `domain-event:processed:${eventId}`;
}

interface RuntimeGlobal {
  __saasflixDomainEventQueue: Queue<DomainEvent> | undefined;
}

const runtimeGlobal = globalThis as typeof globalThis & RuntimeGlobal;

export function getDomainEventQueue(config: RuntimeEnv = parseEnv(process.env)): Queue<DomainEvent> {
  runtimeGlobal.__saasflixDomainEventQueue ??= new Queue<DomainEvent>(DOMAIN_EVENT_QUEUE_NAME, {
    connection: createRedisConnection(config)
  });

  return runtimeGlobal.__saasflixDomainEventQueue;
}

export async function closeDomainEventQueue(): Promise<void> {
  if (runtimeGlobal.__saasflixDomainEventQueue !== undefined) {
    await runtimeGlobal.__saasflixDomainEventQueue.close();
    runtimeGlobal.__saasflixDomainEventQueue = undefined;
  }
}

export async function enqueueDomainEvent(event: DomainEvent, config: RuntimeEnv = parseEnv(process.env)): Promise<string> {
  const parsed = domainEventSchema.parse(event);
  const job = await getDomainEventQueue(config).add(parsed.eventType, parsed, {
    jobId: parsed.idempotencyKey,
    attempts: 3,
    backoff: { type: 'exponential', delay: 1_000 },
    removeOnComplete: { age: 3_600, count: 100 },
    removeOnFail: { age: 86_400, count: 200 }
  });

  return job.id ?? parsed.idempotencyKey;
}

export async function processDomainEvent(event: DomainEvent, config: RuntimeEnv = parseEnv(process.env)): Promise<void> {
  const parsed = domainEventSchema.parse(event);
  logInfo('worker_event_received', { traceId: parsed.traceId, domain: parsed.eventType });
  await getRedisConnection(config).set(processedEventKey(parsed.eventId), parsed.occurredAt, 'EX', 3_600);
}

export function startDomainEventWorker(config: RuntimeEnv = parseEnv(process.env)): Worker<DomainEvent> {
  const worker = new Worker<DomainEvent>(
    DOMAIN_EVENT_QUEUE_NAME,
    async (job: Job<DomainEvent>) => {
      await processDomainEvent(job.data, config);
    },
    {
      connection: createRedisConnection(config),
      concurrency: 4
    }
  );

  worker.on('ready', () => {
    logInfo('worker_ready', { domain: DOMAIN_EVENT_QUEUE_NAME });
  });

  worker.on('completed', (job) => {
    logInfo('worker_job_completed', { traceId: job.data.traceId, domain: job.data.eventType });
  });

  worker.on('failed', (job, error) => {
    if (job === undefined) {
      logInfo('worker_job_failed', { domain: error.message });
      return;
    }

    logInfo('worker_job_failed', { traceId: job.data.traceId, domain: job.data.eventType });
  });

  return worker;
}

export async function waitForProcessedEvent(eventId: string, timeoutMs: number, config: RuntimeEnv = parseEnv(process.env)): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const processedAt = await getRedisConnection(config).get(processedEventKey(eventId));
    if (processedAt !== null) {
      return true;
    }

    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  return false;
}
