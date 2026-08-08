# syntax=docker/dockerfile:1

# Preisalarm as one image serving three roles: migration, web application and
# worker. One image rather than three, so the application and the worker cannot
# end up at different versions against the same database — which is the one
# version mismatch that actually matters here.

# ---------------------------------------------------------------------------
# Builder — the only stage that needs a compiler.
# ---------------------------------------------------------------------------
FROM node:24-slim AS builder

WORKDIR /app

# better-sqlite3 is native. This is exactly the toolchain the recipient must
# never have to install, which is the point of publishing an image at all.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ ca-certificates \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable pnpm

# Dependencies first: they change far less often than the source, so this layer
# survives most rebuilds — which matters most for the emulated arm64 build,
# where compiling the native module is the slow part.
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
# symlink into the store.
#
# Exact rather than approximate: better-sqlite3 v13 needs nothing at runtime but
# itself — it loads `../prebuilds/<target>.node` relative to its own directory,
# and its only dependency, node-addon-api, is build-time headers.
RUN mkdir -p /runtime-modules \
  && cp -RL /app/node_modules/better-sqlite3 /runtime-modules/better-sqlite3

# ---------------------------------------------------------------------------
# Runtime — no compiler, no package manager, no development dependencies.
# ---------------------------------------------------------------------------
FROM node:24-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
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

# The standalone output brings its own node_modules, including the compiled
# better-sqlite3. The worker bundle resolves the same copy from /app.
COPY --from=builder --chown=10001:10001 /app/.next/standalone ./
COPY --from=builder --chown=10001:10001 /app/.next/static ./.next/static
COPY --from=builder --chown=10001:10001 /app/dist ./dist
COPY --from=builder --chown=10001:10001 /app/drizzle ./drizzle
# After the standalone copy, so it lands beside what that brought rather than
# under it. This is what the worker and migration bundles resolve.
COPY --from=builder --chown=10001:10001 /runtime-modules/better-sqlite3 ./node_modules/better-sqlite3
COPY --chown=10001:10001 docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
  && mkdir -p /app/data \
  && chown 10001:10001 /app/data

USER 10001:10001

VOLUME ["/app/data"]
EXPOSE 3000

# Liveness only, and without touching the database on purpose — see the route.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# The entrypoint ends in `exec`, so the process below is the one that receives
# SIGTERM. A shell left in between would swallow it and the worker would never
# run its shutdown handler.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
