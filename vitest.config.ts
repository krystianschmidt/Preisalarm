import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    passWithNoTests: true,
    // Blocks every outbound request for the whole suite. See the setup file.
    setupFiles: ["tests/setup/no-network.ts"],
  },
});
