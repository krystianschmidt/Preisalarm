import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      // Mirrors the "@/*" path mapping in tsconfig.json. Both must agree, or
      // modules resolve under tsc and fail under the test runner.
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@app": fileURLToPath(new URL("./app", import.meta.url)),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    passWithNoTests: true,
    // Only there to end a test that hangs. Many write to a real database file or
    // load the whole application, and a build machine takes its time over both.
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      // Per file, not a single averaged figure: an average hides the thin
      // spots, which are the only interesting part. No threshold on purpose —
      // a target invites writing tests for the easy uncovered lines rather
      // than the risky ones. The output is information, not a gate.
      // The text reporter already breaks results down per file, which is the
      // point — an average hides the thin spots.
      reporter: ["text", "json-summary"],
      include: ["src/**/*.ts"],
      // An entry belongs here only when something ELSE establishes that the
      // module works, and that something else is named. Excluding a module
      // because its figure is inconvenient is the opposite of the point: a
      // total dragged down by code nobody intends to unit-test cannot tell a
      // gap from a decision, so the reader learns nothing when it moves.
      exclude: [
        // Rendered, not unit-tested; covered by the build and by running it.
        "src/components/**",
        // Cron wiring, verified by running the worker. Everything decidable
        // was moved into `runtime.ts` precisely so it could be tested there;
        // what is left needs fake timers, which would mostly assert the fake.
        "src/worker/index.ts",
        // Table declarations. Every database test exercises them at runtime —
        // a percentage over `sqliteTable(...)` calls says nothing about
        // whether the schema is right.
        "src/db/schema.ts",
      ],
    },
    // Blocks every outbound request for the whole suite. See the setup file.
    setupFiles: ["tests/setup/no-network.ts"],
  },
});
