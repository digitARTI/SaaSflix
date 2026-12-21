import type { Pool } from 'pg';

import { getPostgresPool } from './db';

const migrationStatements = [
  `CREATE TABLE IF NOT EXISTS users (
    user_id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE,
    roles text[] NOT NULL,
    plan text NOT NULL,
    mfa_enabled boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS password_credentials (
    user_id uuid PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
    password_hash text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    session_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash text NOT NULL UNIQUE,
    issued_at timestamptz NOT NULL,
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz,
    device_label text NOT NULL,
    ip_hash text NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id)`,
  `CREATE INDEX IF NOT EXISTS sessions_active_idx ON sessions(session_id, token_hash, expires_at) WHERE revoked_at IS NULL`,
  `CREATE TABLE IF NOT EXISTS audit_events (
    event_id uuid PRIMARY KEY,
    user_id uuid NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    type text NOT NULL,
    occurred_at timestamptz NOT NULL,
    metadata jsonb NOT NULL DEFAULT '{}'::jsonb
  )`,
  `CREATE TABLE IF NOT EXISTS privileged_action_inbox (
    action_id text PRIMARY KEY,
    processed_at timestamptz NOT NULL
  )`
];

export async function migrateStagingDatabase(pool: Pool = getPostgresPool()): Promise<void> {
  for (const statement of migrationStatements) {
    await pool.query(statement);
  }
}

