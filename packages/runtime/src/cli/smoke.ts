import { randomUUID } from 'node:crypto';

import { parseStagingEnv } from '@saasflix/config';
import type { DomainEvent } from '@saasflix/contracts';

import { closePostgresPool } from '../db';
import { closeDomainEventQueue, enqueueDomainEvent, waitForProcessedEvent } from '../queue';
import { closeRedisConnection } from '../redis';

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function expectOk(url: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(url, init);
  assert(response.ok, `${url} returned HTTP ${response.status}`);
  return response;
}

async function expectBodyContains(url: string, cookie: string, expectedText: string): Promise<void> {
  const response = await expectOk(url, { headers: { cookie } });
  const text = await response.text();
  assert(text.includes(expectedText), `${url} did not include expected text: ${expectedText}`);
}

async function login(baseUrl: string, email: string, password: string): Promise<string> {
  const response = await expectOk(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password, deviceLabel: 'staging-smoke' })
  });

  const setCookie = response.headers.get('set-cookie');
  assert(setCookie !== null, 'login did not set a session cookie');
  return setCookie.split(';')[0] ?? setCookie;
}

async function closeWithTimeout(name: string, close: () => Promise<void>): Promise<void> {
  const timeout = new Promise<void>((resolve) => {
    setTimeout(() => {
      console.warn(`timed out while closing ${name}`);
      resolve();
    }, 2_000);
  });

  await Promise.race([close(), timeout]);
}

let exitCode = 0;

try {
  const config = parseStagingEnv(process.env);

  await expectOk(`${config.WEB_BASE_URL}/api/health`);
  await expectOk(`${config.ADMIN_BASE_URL}/api/health`);
  await expectOk(`${config.WEB_BASE_URL}/api/ready`);
  await expectOk(`${config.ADMIN_BASE_URL}/api/ready`);

  const memberCookie = await login(config.WEB_BASE_URL, config.STAGING_MEMBER_EMAIL, config.STAGING_MEMBER_PASSWORD);
  await expectBodyContains(`${config.WEB_BASE_URL}/home`, memberCookie, 'Member surface');

  const founderCookie = await login(config.ADMIN_BASE_URL, config.STAGING_FOUNDER_EMAIL, config.STAGING_FOUNDER_PASSWORD);
  await expectBodyContains(config.ADMIN_BASE_URL, founderCookie, 'Admin surface');
  await expectBodyContains(config.ADMIN_BASE_URL, memberCookie, 'Admin access denied');

  const event: DomainEvent = {
    eventId: randomUUID(),
    eventType: 'staging.smoke',
    aggregateId: 'staging',
    occurredAt: new Date().toISOString(),
    version: 1,
    idempotencyKey: `staging-smoke-${randomUUID()}`,
    traceId: `staging-smoke-${randomUUID()}`,
    payload: { source: 'staging-smoke' }
  };

  await enqueueDomainEvent(event, config);
  const processed = await waitForProcessedEvent(event.eventId, 15_000, config);
  assert(processed, 'worker did not process the smoke event within 15 seconds');

  console.log('staging smoke ok');
} catch (error) {
  exitCode = 1;
  console.error(error);
} finally {
  await closeWithTimeout('domain event queue', closeDomainEventQueue);
  await closeWithTimeout('redis', closeRedisConnection);
  await closeWithTimeout('postgres', closePostgresPool);
  process.exit(exitCode);
}
