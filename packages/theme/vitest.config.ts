import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // `node`, not jsdom, for the same reason as `@repo/chapter-theme`: this
    // package is consumed by React Native, and a suite that quietly provided a
    // DOM would hide exactly the regression the ESLint `no-restricted-globals`
    // rule guards against.
    environment: "node",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
  },
  // `src/phone` is React Native's; the phone's own suite reads it the same way
  // (`apps/mobile/vitest.config.ts`).
  resolve: { alias: { "react-native": "react-native-web" } },
});
