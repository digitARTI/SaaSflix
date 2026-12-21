import { describe, expect, it } from 'vitest';

import type { RuntimeEnv } from '@saasflix/config';
import type { UserAccount } from '@saasflix/domain-identity';

import { hashPassword, verifyPassword } from './password';
import { processedEventKey } from './queue';
import { summarizeReadiness } from './readiness';
import {
  createSignedSessionCookieValue,
  parseSignedSessionCookieValue,
  requireSurfaceAccess,
  serializeExpiredSessionCookie,
  serializeSessionCookie
} from './session';

const runtimeConfig: RuntimeEnv = {
  NODE_ENV: 'production',
  APP_ENV: 'staging',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_BUCKET: 'saasflix-staging',
  S3_ACCESS_KEY_ID: 'access',
  S3_SECRET_ACCESS_KEY: 'secret',
  BILLING_PROVIDER: 'stripe',
  BILLING_WEBHOOK_SECRET: 'billing-secret',
  SEARCH_PROVIDER: 'meilisearch',
  MEILISEARCH_URL: 'http://localhost:7700',
  MEILISEARCH_API_KEY: 'meili-key',
  OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
  WEB_BASE_URL: 'http://localhost:3000',
  ADMIN_BASE_URL: 'http://localhost:3001',
  SESSION_COOKIE_SECRET: 'runtime-test-cookie-secret-with-enough-length',
  SESSION_COOKIE_SECURE: false,
  SESSION_TTL_HOURS: 168
};

const founder: UserAccount = {
  userId: '11111111-1111-1111-1111-111111111111',
  email: 'founder@saasflix.local',
  roles: ['founder', 'member'],
  plan: 'ultra',
  mfaEnabled: true
};

const member: UserAccount = {
  userId: '22222222-2222-2222-2222-222222222222',
  email: 'member@saasflix.local',
  roles: ['member'],
  plan: 'pro',
  mfaEnabled: false
};

describe('password hashing', () => {
  it('verifies the original password and rejects other values', () => {
    const hash = hashPassword('correct-password', Buffer.from('00112233445566778899aabbccddeeff', 'hex'));

    expect(verifyPassword('correct-password', hash)).toBe(true);
    expect(verifyPassword('wrong-password', hash)).toBe(false);
  });
});

describe('session cookies', () => {
  it('signs and verifies session cookie values', () => {
    const cookieValue = createSignedSessionCookieValue(
      '33333333-3333-3333-3333-333333333333',
      'raw-session-token',
      runtimeConfig.SESSION_COOKIE_SECRET
    );

    expect(parseSignedSessionCookieValue(cookieValue, runtimeConfig.SESSION_COOKIE_SECRET)).toEqual({
      sessionId: '33333333-3333-3333-3333-333333333333',
      token: 'raw-session-token'
    });
    expect(parseSignedSessionCookieValue(`${cookieValue}tampered`, runtimeConfig.SESSION_COOKIE_SECRET)).toBeNull();
  });

  it('serializes secure attributes from runtime config', () => {
    const cookie = serializeSessionCookie('value', new Date('2030-01-01T00:00:00.000Z'), runtimeConfig);
    const expiredCookie = serializeExpiredSessionCookie({ ...runtimeConfig, SESSION_COOKIE_SECURE: true });

    expect(cookie).toContain('HttpOnly');
    expect(cookie).not.toContain('Secure');
    expect(expiredCookie).toContain('Secure');
    expect(expiredCookie).toContain('Max-Age=0');
  });
});

describe('surface authorization', () => {
  it('allows member surfaces to authenticated members and admin surfaces only to privileged users', () => {
    expect(requireSurfaceAccess(member, 'member')).toEqual(member);
    expect(requireSurfaceAccess(member, 'admin')).toBeNull();
    expect(requireSurfaceAccess(founder, 'admin')).toEqual(founder);
    expect(requireSurfaceAccess(null, 'member')).toBeNull();
  });
});

describe('readiness summary', () => {
  it('marks the surface not ready when any dependency fails', () => {
    const result = summarizeReadiness(
      'web',
      [
        { name: 'config', status: 'ok', latencyMs: 1 },
        { name: 'postgres', status: 'failed', latencyMs: 2, message: 'connection refused' }
      ],
      '2026-04-24T00:00:00.000Z'
    );

    expect(result.status).toBe('not_ready');
    expect(result.checkedAt).toBe('2026-04-24T00:00:00.000Z');
  });
});

describe('queue helpers', () => {
  it('uses stable Redis keys for processed events', () => {
    expect(processedEventKey('evt_123')).toBe('domain-event:processed:evt_123');
  });
});

