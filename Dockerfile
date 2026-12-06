# Production image. Used by `docker compose --profile app up`.
# Stages: deps → builder → runner (the app) and migrate (runs `prisma migrate deploy`).

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# The config needs a URL to load; generate does not connect to it.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci

FROM deps AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

FROM deps AS builder
ARG NEXT_PUBLIC_DEMO_MODE=true
ENV NEXT_PUBLIC_DEMO_MODE=$NEXT_PUBLIC_DEMO_MODE
ENV BUILD_STANDALONE=1
# Placeholder so the settings check passes in real mode. Nothing connects during the
# build, and this stage's ENV does not reach the runner image.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
COPY . .
# The Prisma client was made by `npm ci` (postinstall) in the deps stage.
RUN NODE_OPTIONS=--max-old-space-size=8192 npm run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
