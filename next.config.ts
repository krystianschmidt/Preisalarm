import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Without this, Next walks up and finds C:\Users\kryst\package-lock.json,
  // then treats the home directory as the workspace root. File tracing would
  // then scan far outside the project.
  outputFileTracingRoot: import.meta.dirname,

  // better-sqlite3 is a native module: keep it out of the bundler and let Node
  // require it directly. Without this, any route reading the database fails at
  // build time with an opaque bundling error.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
