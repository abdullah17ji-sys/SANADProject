import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Integration tests against the LOCAL Supabase stack (`supabase start`).
 * Real Postgres, real RLS, real policies — nothing mocked. Skipped when the stack is down.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.int.test.js"],
    globalSetup: ["tests/integration/global-setup.js"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
