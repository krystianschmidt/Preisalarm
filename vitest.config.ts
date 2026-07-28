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
    // Blocks every outbound request for the whole suite. See the setup file.
    setupFiles: ["tests/setup/no-network.ts"],
  },
});
