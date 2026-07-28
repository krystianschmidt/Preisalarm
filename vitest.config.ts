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
      exclude: [
        // Rendered, not unit-tested; covered by the build and by running it.
        "src/components/**",
        // Development data, regenerated rather than asserted on.
        "src/db/seed.ts",
      ],
    },
    // Blocks every outbound request for the whole suite. See the setup file.
    setupFiles: ["tests/setup/no-network.ts"],
  },
});
