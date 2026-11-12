import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.js"],
    // Needs a running local Supabase: `npm run test:integration` (vitest.integration.config.mjs).
    exclude: ["tests/integration/**", "node_modules/**"],
    restoreMocks: true,
    // No Mastra usage telemetry from test runs.
    env: { MASTRA_TELEMETRY_DISABLED: "1" },
  },
});
