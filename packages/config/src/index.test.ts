import { describe, expect, it } from 'vitest';

import { parseEnv, parseStagingEnv } from './index';

describe('parseEnv', () => {
  it('parses known-good env values', () => {
    const parsed = parseEnv({
      DATABASE_URL: 'https://database.local',
      REDIS_URL: 'https://redis.local',
      S3_ENDPOINT: 'https://s3.local',
      S3_BUCKET: 'saasflix-local',
      S3_ACCESS_KEY_ID: 'access-key',
      S3_SECRET_ACCESS_KEY: 'secret-key',
      BILLING_WEBHOOK_SECRET: 'secret',
      MEILISEARCH_URL: 'https://search.local',
      MEILISEARCH_API_KEY: 'key',
      SESSION_COOKIE_SECRET: 'local-cookie-secret-with-enough-length'
    });

    expect(parsed.BILLING_PROVIDER).toBe('stripe');
    expect(parsed.SEARCH_PROVIDER).toBe('meilisearch');
    expect(parsed.APP_ENV).toBe('local');
    expect(parsed.SESSION_COOKIE_SECURE).toBe(true);
  });

  it('enforces staging env requirements', () => {
    const parsed = parseStagingEnv({
      NODE_ENV: 'production',
      APP_ENV: 'staging',
      DATABASE_URL: 'https://database.local',
      REDIS_URL: 'https://redis.local',
      S3_ENDPOINT: 'https://s3.local',
      S3_BUCKET: 'saasflix-staging',
      S3_ACCESS_KEY_ID: 'access-key',
      S3_SECRET_ACCESS_KEY: 'secret-key',
      BILLING_WEBHOOK_SECRET: 'secret',
      MEILISEARCH_URL: 'https://search.local',
      MEILISEARCH_API_KEY: 'key',
      WEB_BASE_URL: 'https://staging-web.saasflix.local',
      ADMIN_BASE_URL: 'https://staging-admin.saasflix.local',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'https://otel.local',
      SESSION_COOKIE_SECRET: 'staging-cookie-secret-with-enough-length',
      SESSION_COOKIE_SECURE: 'false',
      STAGING_FOUNDER_EMAIL: 'founder@saasflix.local',
      STAGING_FOUNDER_PASSWORD: 'founder-password',
      STAGING_MEMBER_EMAIL: 'member@saasflix.local',
      STAGING_MEMBER_PASSWORD: 'member-password'
    });

    expect(parsed.APP_ENV).toBe('staging');
    expect(parsed.SESSION_COOKIE_SECURE).toBe(false);
  });
});
