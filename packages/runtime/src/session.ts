import { createHmac, createHash, randomBytes, randomUUID } from 'node:crypto';
import type { QueryResultRow } from 'pg';

import { parseEnv, type RuntimeEnv } from '@saasflix/config';
import type { AccountRole, MemberPlan, UserAccount } from '@saasflix/domain-identity';
import { assertSurfaceAccess, type PlatformSurface } from '@saasflix/security';

import { getPostgresPool, queryOne } from './db';

export { type PlatformSurface };

export const SESSION_COOKIE_NAME = 'saasflix_session';

interface UserRow extends QueryResultRow {
  readonly user_id: string;
  readonly email: string;
  readonly roles: readonly AccountRole[];
  readonly plan: MemberPlan;
  readonly mfa_enabled: boolean;
}

interface CredentialRow extends QueryResultRow {
  readonly user_id: string;
  readonly password_hash: string;
}

function toUserAccount(row: UserRow): UserAccount {
  return {
    userId: row.user_id,
    email: row.email,
    roles: row.roles,
    plan: row.plan,
    mfaEnabled: row.mfa_enabled
  };
}

function createTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function createSignature(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function createIpHash(ipAddress: string): string {
  return createHash('sha256').update(ipAddress).digest('hex');
}

export function createSignedSessionCookieValue(sessionId: string, token: string, secret: string): string {
  const payload = `${sessionId}.${token}`;
  return `${payload}.${createSignature(payload, secret)}`;
}

export function parseSignedSessionCookieValue(cookieValue: string | undefined, secret: string): { sessionId: string; token: string } | null {
  if (cookieValue === undefined || cookieValue.length === 0) {
    return null;
  }

  const [sessionId, token, signature] = cookieValue.split('.');
  if (sessionId === undefined || token === undefined || signature === undefined) {
    return null;
  }

  const payload = `${sessionId}.${token}`;
  if (createSignature(payload, secret) !== signature) {
    return null;
  }

  return { sessionId, token };
}

export function readSessionCookie(cookieHeader: string | null): string | undefined {
  if (cookieHeader === null) {
    return undefined;
  }

  const cookies = cookieHeader.split(';').map((entry) => entry.trim());
  const prefix = `${SESSION_COOKIE_NAME}=`;
  const sessionCookie = cookies.find((entry) => entry.startsWith(prefix));
  return sessionCookie?.slice(prefix.length);
}

export function serializeSessionCookie(cookieValue: string, expiresAt: Date, config: RuntimeEnv = parseEnv(process.env)): string {
  const maxAgeSeconds = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const attributes = [
    `${SESSION_COOKIE_NAME}=${cookieValue}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
    `Expires=${expiresAt.toUTCString()}`
  ];

  if (config.SESSION_COOKIE_SECURE) {
    attributes.push('Secure');
  }

  return attributes.join('; ');
}

export function serializeExpiredSessionCookie(config: RuntimeEnv = parseEnv(process.env)): string {
  const attributes = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT'
  ];

  if (config.SESSION_COOKIE_SECURE) {
    attributes.push('Secure');
  }

  return attributes.join('; ');
}

export async function findUserByEmail(email: string): Promise<UserAccount | null> {
  const row = await queryOne<UserRow>(
    'SELECT user_id, email, roles, plan, mfa_enabled FROM users WHERE lower(email) = lower($1)',
    [email]
  );

  return row === null ? null : toUserAccount(row);
}

export async function findPasswordCredentialByUserId(userId: string): Promise<CredentialRow | null> {
  return queryOne<CredentialRow>('SELECT user_id, password_hash FROM password_credentials WHERE user_id = $1', [userId]);
}

export interface CreateSessionInput {
  readonly userId: string;
  readonly deviceLabel: string;
  readonly ipAddress: string;
  readonly now?: Date;
  readonly config?: RuntimeEnv;
}

export interface CreatedSession {
  readonly sessionId: string;
  readonly cookieValue: string;
  readonly expiresAt: Date;
}

export async function createSession(input: CreateSessionInput): Promise<CreatedSession> {
  const config = input.config ?? parseEnv(process.env);
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + config.SESSION_TTL_HOURS * 60 * 60 * 1000);
  const sessionId = randomUUID();
  const token = randomBytes(32).toString('base64url');
  const cookieValue = createSignedSessionCookieValue(sessionId, token, config.SESSION_COOKIE_SECRET);

  await getPostgresPool(config).query(
    `INSERT INTO sessions (session_id, user_id, token_hash, issued_at, expires_at, device_label, ip_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [sessionId, input.userId, createTokenHash(token), now.toISOString(), expiresAt.toISOString(), input.deviceLabel, createIpHash(input.ipAddress)]
  );

  await getPostgresPool(config).query(
    `INSERT INTO audit_events (event_id, user_id, type, occurred_at, metadata)
     VALUES ($1, $2, 'session_created', $3, $4::jsonb)`,
    [randomUUID(), input.userId, now.toISOString(), JSON.stringify({ deviceLabel: input.deviceLabel })]
  );

  return { sessionId, cookieValue, expiresAt };
}

export async function getActorFromSessionToken(cookieValue: string | undefined, config: RuntimeEnv = parseEnv(process.env)): Promise<UserAccount | null> {
  const parsed = parseSignedSessionCookieValue(cookieValue, config.SESSION_COOKIE_SECRET);
  if (parsed === null) {
    return null;
  }

  const row = await queryOne<UserRow>(
    `SELECT u.user_id, u.email, u.roles, u.plan, u.mfa_enabled
     FROM sessions s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.session_id = $1
       AND s.token_hash = $2
       AND s.revoked_at IS NULL
       AND s.issued_at <= now()
       AND s.expires_at > now()`,
    [parsed.sessionId, createTokenHash(parsed.token)]
  );

  return row === null ? null : toUserAccount(row);
}

export async function getActorFromCookieHeader(cookieHeader: string | null, config: RuntimeEnv = parseEnv(process.env)): Promise<UserAccount | null> {
  return getActorFromSessionToken(readSessionCookie(cookieHeader), config);
}

export async function getActorFromRequest(request: Request, config: RuntimeEnv = parseEnv(process.env)): Promise<UserAccount | null> {
  return getActorFromCookieHeader(request.headers.get('cookie'), config);
}

export function requireSurfaceAccess(actor: UserAccount | null, surface: PlatformSurface): UserAccount | null {
  return assertSurfaceAccess(actor, surface) ? actor : null;
}

export async function revokeSessionCookie(cookieValue: string | undefined, config: RuntimeEnv = parseEnv(process.env)): Promise<void> {
  const parsed = parseSignedSessionCookieValue(cookieValue, config.SESSION_COOKIE_SECRET);
  if (parsed === null) {
    return;
  }

  await getPostgresPool(config).query(
    `UPDATE sessions
     SET revoked_at = now()
     WHERE session_id = $1 AND token_hash = $2 AND revoked_at IS NULL`,
    [parsed.sessionId, createTokenHash(parsed.token)]
  );
}
