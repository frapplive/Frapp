import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // The in-process Postgres takes a few seconds to start on a cold runner.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
