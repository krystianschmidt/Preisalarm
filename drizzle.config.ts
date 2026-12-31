import { defineConfig } from "drizzle-kit";

import { loadEnvFile } from "./src/lib/cli";

// drizzle-kit does not read `.env` by itself. Without this, `pnpm db:migrate`
// would migrate the default file while app and worker open the configured one.
loadEnvFile();

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env["DATABASE_URL"]?.trim() || "./data/app.db",
  },
});
