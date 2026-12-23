import { defineConfig } from "vitest/config";
import { sharedWorker } from "../../../vitest/shared-worker.mjs";

// The two suites `shared-worker.test.mjs` runs.
export default defineConfig({
  plugins: [sharedWorker()],
  test: {
    environment: "jsdom",
    globals: true,
    include: ["**/*.spec.mjs"],
  },
});
