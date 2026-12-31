import { defineConfig } from "drizzle-kit";

// Only for `pnpm db:generate`, which compares the schema with the migrations
// and opens no database. None is named here, so `drizzle-kit studio` does not
// start: it would run SQL for any web page, see docs/security-advisories.md.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
});
