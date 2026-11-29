import type { NextConfig } from "next";

import { parseAllowedOrigins } from "./src/lib/origins";

const allowedOrigins = parseAllowedOrigins(process.env["APP_ORIGINS"]);

// Said once, at startup, because the alternative is discovering the list only
// through requests that fail. An empty list is not printed: locally there is no
// proxy and nothing to configure.
if (allowedOrigins.length > 0) {
  console.log(
    `Erlaubte Hosts für Server Actions: ${allowedOrigins.join(", ")}`,
  );
}

const nextConfig: NextConfig = {
  // Ships the server plus only the dependencies it actually reached, so the
  // runtime image carries no build toolchain and no development dependencies.
  output: "standalone",

  // Without this, Next walks up and finds the user profile's package-lock.json,
  // then treats the home directory as the workspace root. File tracing would
  // then scan far outside the project.
  outputFileTracingRoot: import.meta.dirname,

  // better-sqlite3 is a native module: keep it out of the bundler and let Node
  // require it directly. Without this, any route reading the database fails at
  // build time with an opaque bundling error.
  serverExternalPackages: ["better-sqlite3"],

  experimental: {
    // Only when configured. Handing Next an empty list is not the same as not
    // configuring it, and the local setup must keep working untouched.
    ...(allowedOrigins.length > 0 ? { serverActions: { allowedOrigins } } : {}),
  },
};

export default nextConfig;
