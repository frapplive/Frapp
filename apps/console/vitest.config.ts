import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "server",
          environment: "node",
          include: ["src/**/*.spec.ts"],
          globalSetup: ["src/testing/migrated-database.ts"],
          // The in-process Postgres takes a few seconds to start on a cold runner.
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
      {
        // The React pages (web/), in a DOM. JSX is compiled the way web/tsconfig.json says.
        // `npm test` runs this project apart from the server one: sharing a worker pool with the in-process Postgres
        // specs starved the pages, and a find that waits 5 s ran past vitest's own 5 s cap (#7701). The cap sits
        // above the 5 s wait in web/testing/setup.ts, so a slow find fails with its own message, not a timeout.
        test: {
          name: "web",
          environment: "jsdom",
          include: ["web/**/*.spec.{ts,tsx}"],
          setupFiles: ["web/testing/setup.ts"],
          testTimeout: 15_000,
        },
      },
    ],
  },
});
