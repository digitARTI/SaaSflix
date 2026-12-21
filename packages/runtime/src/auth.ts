import { randomUUID } from 'node:crypto';

import { parseEnv, parseStagingEnv, type RuntimeEnv, type StagingRuntimeEnv } from '@saasflix/config';
import type { AccountRole, MemberPlan, UserAccount } from '@saasflix/domain-identity';

import { getPostgresPool } from './db';
import { hashPassword, verifyPassword } from './password';
import { createSession, findPasswordCredentialByUserId, findUserByEmail, serializeSessionCookie } from './session';

export interface LoginInput {
  readonly email: string;
  readonly password: string;
  readonly deviceLabel: string;
  readonly ipAddress: string;
  readonly config?: RuntimeEnv;
}

export type LoginResult =
  | {
      readonly ok: true;
      readonly actor: UserAccount;
      readonly setCookie: string;
      readonly expiresAt: string;
    }
  | {
      readonly ok: false;
      readonly reason: 'invalid_credentials';
    };

export async function loginWithPassword(input: LoginInput): Promise<LoginResult> {
  const config = input.config ?? parseEnv(process.env);
  const actor = await findUserByEmail(input.email);
  if (actor === null) {
    return { ok: false, reason: 'invalid_credentials' };
  }

  const credential = await findPasswordCredentialByUserId(actor.userId);
  if (credential === null || !verifyPassword(input.password, credential.password_hash)) {
    return { ok: false, reason: 'invalid_credentials' };
  }

  const session = await createSession({
    userId: actor.userId,
    deviceLabel: input.deviceLabel,
    ipAddress: input.ipAddress,
    config
  });

  return {
    ok: true,
    actor,
    setCookie: serializeSessionCookie(session.cookieValue, session.expiresAt, config),
    expiresAt: session.expiresAt.toISOString()
  };
}

export interface SeedUserInput {
  readonly userId: string;
  readonly email: string;
  readonly password: string;
  readonly roles: readonly AccountRole[];
  readonly plan: MemberPlan;
  readonly mfaEnabled: boolean;
}

export async function upsertSeedUser(input: SeedUserInput, config: RuntimeEnv = parseEnv(process.env)): Promise<void> {
  const pool = getPostgresPool(config);
  await pool.query(
    `INSERT INTO users (user_id, email, roles, plan, mfa_enabled, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (email)
     DO UPDATE SET roles = EXCLUDED.roles, plan = EXCLUDED.plan, mfa_enabled = EXCLUDED.mfa_enabled, updated_at = now()`,
    [input.userId, input.email, input.roles, input.plan, input.mfaEnabled]
  );

  const user = await findUserByEmail(input.email);
  if (user === null) {
    throw new Error(`Seeded user ${input.email} was not persisted.`);
  }

  await pool.query(
    `INSERT INTO password_credentials (user_id, password_hash, updated_at)
     VALUES ($1, $2, now())
     ON CONFLICT (user_id)
     DO UPDATE SET password_hash = EXCLUDED.password_hash, updated_at = now()`,
    [user.userId, hashPassword(input.password)]
  );
}

export async function seedStagingUsers(config: StagingRuntimeEnv = parseStagingEnv(process.env)): Promise<void> {
  await upsertSeedUser(
    {
      userId: '11111111-1111-1111-1111-111111111111',
      email: config.STAGING_FOUNDER_EMAIL,
      password: config.STAGING_FOUNDER_PASSWORD,
      roles: ['founder', 'admin', 'member'],
      plan: 'ultra',
      mfaEnabled: true
    },
    config
  );

  await upsertSeedUser(
    {
      userId: '22222222-2222-2222-2222-222222222222',
      email: config.STAGING_MEMBER_EMAIL,
      password: config.STAGING_MEMBER_PASSWORD,
      roles: ['member'],
      plan: 'pro',
      mfaEnabled: false
    },
    config
  );

  await getPostgresPool(config).query(
    `INSERT INTO audit_events (event_id, user_id, type, occurred_at, metadata)
     VALUES ($1, $2, 'privileged_action', now(), $3::jsonb)
     ON CONFLICT (event_id) DO NOTHING`,
    [randomUUID(), '11111111-1111-1111-1111-111111111111', JSON.stringify({ action: 'staging.seed_users' })]
  );
}

