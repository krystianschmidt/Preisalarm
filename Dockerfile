# syntax=docker/dockerfile:1

# Preisalarm as one image serving three roles: migration, web application and
# worker. One image rather than three, so the application and the worker cannot
# end up at different versions against the same database — which is the one
# version mismatch that actually matters here.

# ---------------------------------------------------------------------------
# Builder. It runs on the processor of the machine that builds, whatever the
# image is for: everything it produces is JavaScript, and better-sqlite3 brings
# a finished binary for each processor. So nothing is compiled, there is no
# compiler to install, and only the few commands of the second stage have to be
# emulated for arm64.
# ---------------------------------------------------------------------------
FROM --platform=$BUILDPLATFORM node:24-slim AS builder

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

RUN corepack enable pnpm

# Dependencies first: they change far less often than the source, so this layer
# survives most rebuilds.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Three outputs: the standalone server, and the two bundles that let the runtime
# image carry no development dependencies (no tsx, no TypeScript).
RUN pnpm build \
  && pnpm build:worker \
  && pnpm build:migrate

# The standalone output carries better-sqlite3 only inside pnpm's `.pnpm` store
# layout, which Next's own traced requires resolve and ordinary module
# resolution does not: from /app/dist/worker.mjs, `require("better-sqlite3")`
# looks for /app/node_modules/better-sqlite3 and finds nothing. So the resolved
# package is lifted out here, dereferenced (`-L`) because pnpm's entry is a
# symlink into the store. It needs nothing at runtime but itself.
RUN mkdir -p /runtime-modules \
  && cp -RL /app/node_modules/better-sqlite3 /runtime-modules/better-sqlite3

# ---------------------------------------------------------------------------
# Runtime — no sources, no development dependencies.
# ---------------------------------------------------------------------------
FROM node:24-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    DATABASE_URL=/app/data/app.db \
    MIGRATIONS_DIR=/app/drizzle \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# A fixed unprivileged id rather than the image's `node` user: a named volume
# inherits the ownership of the directory it is first mounted over, so creating
# /app/data with this owner here is what makes the volume writable later —
# without the container ever starting as root to fix it up.
RUN groupadd --gid 10001 preisalarm \
  && useradd --uid 10001 --gid 10001 --no-create-home preisalarm

COPY --from=builder --chown=10001:10001 /app/.next/standalone ./
COPY --from=builder --chown=10001:10001 /app/.next/static ./.next/static
COPY --from=builder --chown=10001:10001 /app/dist ./dist
COPY --from=builder --chown=10001:10001 /app/drizzle ./drizzle
# After the standalone copy, so it lands beside what that brought rather than
# under it. This is what the worker and migration bundles resolve.
COPY --from=builder --chown=10001:10001 /runtime-modules/better-sqlite3 ./node_modules/better-sqlite3
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /app/data \
  && chown 10001:10001 /app/data

USER 10001:10001

# Do all three start? Asked here, once per processor and as the user they will
# run as, instead of by the recipient. The page has to say that there are no
# products yet: one that cannot read its database answers with 200 as well.
RUN <<'PROBE'
set -e
export DATABASE_URL=/tmp/probe/app.db
node dist/migrate.mjs
node dist/worker.mjs --once
node server.js &
server=$!
node --input-type=module -e "
  const end = Date.now() + 90_000;
  for (;;) {
    const page = await fetch('http://127.0.0.1:3000/produkte').then((answer) => answer.text(), String);
    if (page.includes('Noch keine Produkte')) break;
    if (Date.now() > end) throw new Error(page);
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
"
kill $server
wait $server || true
rm -rf /tmp/probe
PROBE

VOLUME ["/app/data"]
EXPOSE 3000

# No HEALTHCHECK here: it would apply to the worker and the migration as well,
# which have no address to ask. It belongs to the one service that has one, see
# docker-compose.yml.

# The entrypoint ends in `exec`, so the process below is the one that receives
# SIGTERM. A shell left in between would swallow it and the worker would never
# run its shutdown handler.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
