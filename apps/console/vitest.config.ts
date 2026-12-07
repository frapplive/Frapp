import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "server",
          environment: "node",
          include: ["src/**/*.spec.ts"],
          // The in-process Postgres takes a few seconds to start on a cold runner.
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        // The React pages (web/), in a DOM. JSX is compiled the way web/tsconfig.json says.
        test: { name: "web", environment: "jsdom", include: ["web/**/*.spec.{ts,tsx}"], setupFiles: ["web/testing/setup.ts"] },
      },
    ],
  },
});
