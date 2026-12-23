import { defineConfig, type Plugin } from "vitest/config";

/** Next turns an imported picture into its address and size; vitest has to be told. */
const pictures: Plugin = {
  name: "landing-pictures",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".webp")) return null;
    const src = JSON.stringify(`/_next/static/media/${id.split("/").pop()}`);
    return `export default { src: ${src}, width: 1200, height: 800 };`;
  },
};

export default defineConfig({
  plugins: [pictures],
  /*
   * The tsconfig keeps `jsx: "preserve"` for Next, which leaves JSX for the
   * transformer to handle. `app/pages.spec.ts` renders every page to
   * markup in node, so vitest has to compile it itself: the
   * automatic runtime, the same one Next's compiler uses.
   */
  oxc: { jsx: { runtime: "automatic" } },
  test: {
    environment: "node",
    include: ["**/*.spec.{ts,tsx}"],
    /*
     * `tests/visual/` is the Playwright fold suite and runs under
     * `npm run test:fold`, not vitest — its specs import `@playwright/test`,
     * which throws `did not expect test.describe() to be called here` outside a
     * Playwright runner. So this entry is load-bearing: drop it and
     * `npm run test -w apps/landing` dies on collection.
     *
     * **Nothing catches that for you.** `vitest-collection.spec.ts` reports
     * files matching NEITHER array, and `tests/visual/fold.spec.ts` matches
     * `include` — so that guard returns clean with or without this line, and a
     * second Playwright spec added under some other directory would slip past
     * it the same way. The guard covers silently-skipped suites, not
     * wrongly-collected ones. Same shape as `apps/web/vitest.config.ts`.
     */
    exclude: ["**/node_modules/**", "**/.next/**", "**/tests/visual/**"],
  },
});
