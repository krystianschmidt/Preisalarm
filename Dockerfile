# syntax=docker/dockerfile:1

# Preisalarm as one image serving four roles: migration, web application, worker
# and backup. One image for all of them, so the application and the worker cannot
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

# The standalone server, and the bundles that let the runtime image carry no
# development dependencies (no tsx, no TypeScript).
RUN pnpm build \
  && pnpm build:worker \
  && pnpm build:migrate \
  && pnpm build:backup

# Next lets a request past `proxy.ts` if a header carries the id of this build.
# The id is in the image, so whoever can pull that could use it from any web
# page. A header cannot hold a line break: with one in the id, no request can
# carry it.
RUN node --input-type=module - <<'SEAL'
import { readFileSync, writeFileSync } from "node:fs";
const file = ".next/standalone/.next/server/preview-props.json";
const props = JSON.parse(readFileSync(file, "utf8"));
props.previewModeId = `${props.previewModeId}\n`;
writeFileSync(file, JSON.stringify(props));
SEAL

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

# Nothing gets installed in here any more, and the tools for that only bring
# their known vulnerabilities along.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
  /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
  /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Owned by root, so what runs here can read its own program but not change it.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/drizzle ./drizzle
# After the standalone copy, so it lands beside what that brought rather than
# under it. This is what the bundles resolve.
COPY --from=builder /runtime-modules/better-sqlite3 ./node_modules/better-sqlite3
COPY docker-entrypoint.sh docker-backup.sh /usr/local/bin/

RUN chmod +x /usr/local/bin/docker-entrypoint.sh /usr/local/bin/docker-backup.sh \
  && mkdir -p /app/data \
  && chown 10001:10001 /app/data

USER 10001:10001

# Do they all start? Asked here, once per processor and as the user they will
# run as, instead of by the recipient. The page has to say that there are no
# products yet: one that cannot read its database answers with 200 as well. And
# under a foreign name it has to answer nothing, not even to somebody who knows
# the id from above.
RUN <<'PROBE'
set -e
export DATABASE_URL=/tmp/probe/app.db
node dist/migrate.mjs
node dist/worker.mjs --once
node dist/backup.mjs
node server.js &
server=$!
node --input-type=module - <<'ASK'
import { readFileSync } from "node:fs";
import { get } from "node:http";
const address = "http://127.0.0.1:3000/produkte";
const end = Date.now() + 90_000;
for (;;) {
  const page = await fetch(address).then((answer) => answer.text(), String);
  if (page.includes("Noch keine Produkte")) break;
  if (Date.now() > end) throw new Error(page);
  await new Promise((resolve) => setTimeout(resolve, 500));
}
const { previewModeId } = JSON.parse(readFileSync(".next/server/preview-props.json", "utf8"));
const headers = { host: "fremd.example", "x-prerender-revalidate": previewModeId.trim() };
const { statusCode } = await new Promise((resolve, reject) => {
  get(address, { headers }, resolve).on("error", reject);
});
if (statusCode !== 403) throw new Error(`fremd.example was answered with ${statusCode}`);
ASK
kill $server
wait $server || true
rm -rf /tmp/probe
PROBE

# What the pages show as their version, as `git describe` says it. There is no
# history in the build context, so whoever builds has to say it. Without it the
# pages call the image self-built. This late, because it differs every time.
ARG APP_VERSION=
ENV APP_VERSION=$APP_VERSION

VOLUME ["/app/data"]
EXPOSE 3000

# No HEALTHCHECK here: it would apply to every role, and only one of them has an
# address to ask. Each service states its own, see docker-compose.yml.

# The entrypoint ends in `exec`, so the process below is the one that receives
# SIGTERM. A shell left in between would swallow it and the worker would never
# run its shutdown handler.
ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
