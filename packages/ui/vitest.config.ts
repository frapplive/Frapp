import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    setupFiles: ["../theme/vitest.setup.ts", "./vitest.setup.ts"],
  },
  define: { __DEV__: true, IS_REACT_ACT_ENVIRONMENT: true },
  resolve: {
    dedupe: ["react"],
    // As the phone's own suite (`apps/mobile/vitest.config.ts`): React Native
    // itself is Flow source no test runner loads.
    alias: { "react-native": "react-native-web" },
  },
});
