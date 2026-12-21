# M13 Launch Readiness Checklist

- CI gates enforce install, lint, typecheck, unit tests, web/admin production builds, staging env validation, and compose config validation.
- Staging configuration validation covers DB, Redis, S3-compatible storage, search, telemetry, cookie/session, and seeded-user settings.
- Security-sensitive staging auth uses hashed passwords, signed HTTP-only cookies, hashed session tokens, server-side role checks, and audit rows.
- Protected member/admin routes derive the actor from server-side session state, not hardcoded route actors.
- Health and readiness endpoints distinguish liveness from dependency readiness across config, DB, Redis, queue, search, storage, and OTEL.
- Worker staging readiness requires a long-running Redis queue consumer and a passing `pnpm staging:smoke`.
- Deployment readiness requires:
  - `pnpm install --frozen-lockfile`
  - `pnpm check`
  - `pnpm --filter @saasflix/web build`
  - `pnpm --filter @saasflix/admin build`
  - `pnpm staging:check-env`
  - `docker compose -f infra/docker/docker-compose.staging.yml config`
  - `docker compose -f infra/docker/docker-compose.staging.yml build`
  - `docker compose -f infra/docker/docker-compose.staging.yml up -d`
  - `pnpm staging:migrate && pnpm staging:seed && pnpm staging:smoke`
- Rollback and data-reset procedures are documented in `infra/runbooks/STAGING-DEPLOY.md`.
- Production launch still requires provider-backed secret management, backup/restore drills, and alert dashboards.
