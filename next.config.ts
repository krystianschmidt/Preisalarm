import type { NextConfig } from "next";

/**
 * What a page of this application may do in a browser, and what another page
 * may do with it.
 *
 * `frame-ancestors` is why this exists: nobody signs in here, so a page that
 * laid this one invisibly over itself could have a visitor's click land on
 * „Endgültig löschen“. The rest keeps a script that ever got in from loading
 * more of its kind or sending anything away.
 *
 * Inline scripts stay allowed, because Next delivers the page's data in them.
 * And `upgrade-insecure-requests` is missing on purpose, although every
 * example has it: in a home network this is served over plain HTTP, where it
 * keeps every file from loading.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  // React's development build evaluates code to reconstruct call stacks.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  // Ships the server plus only the dependencies it actually reached, so the
  // runtime image carries no build toolchain and no development dependencies.
  //
  // It also ships this configuration as it was at build time: nothing here may
  // depend on a variable that is set when the container starts. The addresses
  // the application answers under are read in `proxy.ts` for that reason.
  output: "standalone",

  // Without this, Next walks up and finds the user profile's package-lock.json,
  // then treats the home directory as the workspace root. File tracing would
  // then scan far outside the project.
  outputFileTracingRoot: import.meta.dirname,

  // better-sqlite3 is a native module: keep it out of the bundler and let Node
  // require it directly. Without this, any route reading the database fails at
  // build time with an opaque bundling error.
  serverExternalPackages: ["better-sqlite3"],

  // It brings a finished binary for every platform, and the build keeps only
  // the ones for the processor it runs on. The image is built on one processor
  // for two, so both Linux binaries have to come along.
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/.pnpm/better-sqlite3@*/node_modules/better-sqlite3/prebuilds/linux-*.node",
    ],
  },

  // There are no pictures here, so nobody needs a service that fetches and
  // re-encodes them. This turns its address off, and `pnpm-workspace.yaml`
  // leaves out the native library behind it.
  images: { unoptimized: true },

  poweredByHeader: false,

  // Left on, `next dev` writes instructions for coding agents into AGENTS.md at
  // every start, and a build can stop to recommend an upgrade. What applies
  // here is written in CLAUDE.md, and `pnpm audit` speaks up about versions.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // Every page is rendered anew, so there is nothing to keep but the icon,
    // and that fits in memory. In the container the program's own folder is
    // read-only, and each attempt to write there would log an error.
    isrFlushToDisk: false,
  },

  // A page change takes the link to the icon out of the page and puts it back.
  // A browser that looks in between asks for this name instead.
  async rewrites() {
    return [{ source: "/favicon.ico", destination: "/icon.svg" }];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // A shop need not learn from which address its offer was opened.
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
