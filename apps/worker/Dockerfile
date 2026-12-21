FROM node:22-alpine
WORKDIR /app
RUN corepack enable
COPY . .
RUN CI=true pnpm install --frozen-lockfile --ignore-scripts
CMD ["pnpm", "--filter", "@saasflix/worker", "start"]
