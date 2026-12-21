FROM node:22-alpine AS builder
WORKDIR /app
RUN corepack enable
COPY . .
RUN CI=true pnpm install --frozen-lockfile --ignore-scripts
RUN pnpm --filter @saasflix/web build

FROM node:22-alpine AS runner
WORKDIR /app
RUN corepack enable
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=builder /app .
EXPOSE 3000
CMD ["pnpm", "--filter", "@saasflix/web", "start"]
