# Staging Deploy Runbook

## Preconditions
- Docker daemon and Docker Compose are available.
- Staging environment variables are exported in the shell running the root staging scripts: `pnpm staging:check-env`, `pnpm staging:migrate`, `pnpm staging:seed`, and `pnpm staging:smoke`. Start from `.env.example` for local compose defaults.
- Target commit passes:
  - `pnpm install --frozen-lockfile`
  - `pnpm check`
  - `pnpm --filter @saasflix/web build`
  - `pnpm --filter @saasflix/admin build`
  - `pnpm staging:check-env`
  - `docker compose -f infra/docker/docker-compose.staging.yml config`
- For shared hosts, override all compose-local secrets before deployment.

## Build And Start
1. `docker compose -f infra/docker/docker-compose.staging.yml build`
2. `docker compose -f infra/docker/docker-compose.staging.yml up -d postgres redis meilisearch minio otel-collector`
3. `docker compose -f infra/docker/docker-compose.staging.yml run --rm minio-init`
4. `pnpm staging:migrate`
5. `pnpm staging:seed`
6. `docker compose -f infra/docker/docker-compose.staging.yml up -d web admin worker`

## Verify
- Liveness:
  - `curl http://localhost:3000/api/health`
  - `curl http://localhost:3001/api/health`
- Readiness:
  - `curl http://localhost:3000/api/ready`
  - `curl http://localhost:3001/api/ready`
- Smoke:
  - `pnpm staging:smoke`
- Logs:
  - `docker compose -f infra/docker/docker-compose.staging.yml logs -f web admin worker`

## Rollback
1. `docker compose -f infra/docker/docker-compose.staging.yml down`
2. Checkout previous known-good commit.
3. Repeat build, migrate, seed, and smoke verification.

## Data Reset
- To destroy staging data on a disposable host:
  - `docker compose -f infra/docker/docker-compose.staging.yml down -v`
