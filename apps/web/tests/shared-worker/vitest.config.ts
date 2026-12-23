import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { sharedWorker } from "../../../../scripts/vitest/shared-worker.mjs";

// The two small suites `shared-worker.spec.ts` runs.
export default defineConfig({
  plugins: [react(), sharedWorker()],
  test: {
    environment: "jsdom",
    globals: true,
    include: ["**/file-*.ts"],
  },
});
