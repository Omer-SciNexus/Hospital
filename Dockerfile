# Production image. Used by `docker compose --profile app up`.
# Stages: deps → builder → runner (the app), migrate (runs `prisma migrate deploy`)
# and tasks (the npm scripts for operators, such as staff:invite).

FROM node:22-alpine AS base
RUN apk add --no-cache libc6-compat
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS deps
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# The config needs a URL to load; generate does not connect to it.
# The npm cache stays between builds, so a rebuild downloads only what changed.
RUN --mount=type=cache,target=/root/.npm \
    DATABASE_URL=postgresql://build:build@localhost:5432/build npm ci --fetch-retries=5
# npm skips optional packages without a word when their download fails (bad network).
# Stop here with a clear message rather than with a strange compiler error later.
RUN node -e "require('@next/swc-linux-' + process.arch + '-musl'); require('sharp')" \
    || (echo "Native packages are missing (network problem during npm ci?). Build again." && exit 1)

FROM deps AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

# For one-off jobs: invite the first admin, run the clean-up from a scheduler.
#   docker compose --profile tools run --rm tasks npm run staff:invite -- --email … --roles admin
FROM deps AS tasks
COPY . .
CMD ["npm", "run", "data:housekeeping"]

FROM deps AS builder
# NEXT_PUBLIC_* values are baked into the build, so they are build arguments.
ARG NEXT_PUBLIC_DEMO_MODE=true
ARG NEXT_PUBLIC_SITE_URL=http://localhost:3000
ARG NEXT_PUBLIC_TEST_VERSION=false
ENV NEXT_PUBLIC_DEMO_MODE=$NEXT_PUBLIC_DEMO_MODE
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_TEST_VERSION=$NEXT_PUBLIC_TEST_VERSION
ENV BUILD_STANDALONE=1
# Placeholders so the settings check passes in real mode. Nothing connects or signs
# anything during the build, and this stage's ENV does not reach the runner image.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
ENV BETTER_AUTH_SECRET=build-time-placeholder-not-used-at-runtime
ENV SMTP_HOST=localhost
ENV MAIL_FROM=build@localhost
COPY . .
# The Prisma client was made by `npm ci` (postinstall) in the deps stage.
RUN NODE_OPTIONS=--max-old-space-size=8192 npm run build

FROM base AS runner
# The commit this image was built from, shown by /api/health (the deploy waits for it).
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
USER nextjs
EXPOSE 3000
# Healthy = the server answers and, in real mode, reaches the database.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3   CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "server.js"]
