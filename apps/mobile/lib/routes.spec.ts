import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { arrivalOf, isOldRoute } from "@/frapp/flip-map";
import { TAB_KEYS } from "@/frapp/shell/places";

/**
 * Route-literal guard.
 *
 * `app.json` sets `experiments.typedRoutes: true`, which makes expo-router
 * generate a union of real routes into `.expo/types` and narrow `Href` to it.
 * That never happens in CI: `.expo/` and `expo-env.d.ts` are gitignored
 * (`apps/mobile/.gitignore`) and written only by `expo start`, while CI runs a
 * bare `tsc`. With the generated types absent, `Href` widens back to `string`
 * and every route literal in the app is unchecked — verified by handing `Href`
 * a nonexistent path and watching `tsc --noEmit` pass.
 *
 * So the "route strings are compile-checked against the file tree" guarantee in
 * spec/ui/mobile/navigation.md is not delivered by the compiler in the place it
 * matters. This suite delivers it instead, by doing the same comparison against
 * the real file tree at test time. It is deliberately static rather than a
 * render test: it is checking the shape of the route graph, not behavior.
 *
 * Added in S2 (#957), the slice that renamed or deleted every route at once.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(here, "..", "app");
const scanRoots = [
  appDir,
  here,
  path.join(here, "..", "components"),
  // The new tree (UI cutover, `spec/ui/cutover.md`): its shell's tabs and its
  // screens navigate from here, outside `app/`.
  path.join(here, "..", "frapp"),
];

function walk(dir: string): string[] {
  // The string form, matching `apps/api/.../dto-constraint-coverage.spec.ts`.
  // `withFileTypes` would be tidier but needs `Dirent.parentPath`, which only
  // exists from Node 20.12. That was load-bearing when `engines` allowed >=18:
  // a contributor on 18 or 20.11 got a TypeError at collection time and lost
  // both guards in this file, and CI's Node 20 would never have shown it.
  // `engines` now requires at least Node 24 and CI pins 24, so the hazard is gone — the string
  // form stays only to match its sibling, not because it is still required.
  // Directories are harmless here: every caller filters by file extension.
  return readdirSync(dir, { recursive: true })
    .map(String)
    .map((entry) => path.join(dir, entry));
}

function isRouteFile(file: string): boolean {
  const base = path.basename(file);
  return (
    file.endsWith(".tsx") &&
    base !== "_layout.tsx" &&
    // `+not-found` is expo-router's catch-all, not an addressable route.
    !base.startsWith("+")
  );
}

/**
 * Every spelling expo-router accepts for one route file. A group segment
 * (`(tabs)`) may be written or omitted, and a trailing `index` is the parent
 * path itself.
 */
function hrefVariants(routeFile: string): string[] {
  const segments = path
    .relative(appDir, routeFile)
    .replace(/\.tsx$/, "")
    .split(path.sep);

  const withoutIndex =
    segments[segments.length - 1] === "index"
      ? segments.slice(0, -1)
      : segments;
  const withoutGroups = withoutIndex.filter((s) => !s.startsWith("("));

  return [`/${withoutIndex.join("/")}`, `/${withoutGroups.join("/")}`];
}

const routeFiles = walk(appDir).filter(isRouteFile);

const validHrefs = new Set(routeFiles.flatMap(hrefVariants));

const LITERAL_PATTERNS = [
  /asRoute\(\s*"([^"]+)"\s*\)/g,
  /href="([^"]+)"/g,
  // Object-property form. A role-gated row list is naturally written as
  // `[{ href: "/host-check-in", … }]`, which the JSX-attribute pattern misses.
  /href:\s*"([^"]+)"/g,
  /router\.(?:replace|push|navigate|dismissTo)\(\s*"([^"]+)"\s*\)/g,
  // Object form. A route that takes a param has to be navigated as
  // `router.push({ pathname: "/chat-thread", params: { channelId } })`, which
  // every pattern above misses — the href is not a bare string literal at the
  // call site. Added with #937 C1, whose chat list is the first screen to
  // navigate with a param; without it the s04 → s05 link was invisible here.
  /pathname:\s*"([^"]+)"/g,
];

type Usage = { file: string; href: string };

function collectUsages(): Usage[] {
  const usages: Usage[] = [];

  // The four scan roots are disjoint siblings, so no dedupe is needed.
  for (const root of scanRoots) {
    for (const file of walk(root)) {
      if (!/\.tsx?$/.test(file) || file.includes(".spec.")) continue;

      const source = readFileSync(file, "utf8");
      for (const pattern of LITERAL_PATTERNS) {
        for (const match of source.matchAll(pattern)) {
          // The path is what must resolve; a query string is the screen's
          // params (`/directory?sort=points`, #5950).
          const href = match[1].split("?")[0]!;
          // Only in-app paths are ours to resolve; external URLs and template
          // placeholders are somebody else's contract.
          if (!href.startsWith("/")) continue;
          usages.push({ file: path.relative(appDir, file), href });
        }
      }
    }
  }

  return usages;
}

describe("route literals", () => {
  it("finds route files to check against", () => {
    expect(routeFiles.length).toBeGreaterThan(10);
  });

  /**
   * `app/` and the new tree (`frapp/`) name only real routes. Today's code
   * in `lib/` and `components/` still names the routes from before the flip
   * (#6460): those are let through when the flip map opens them, which is
   * how a push target or a link naming one lands (`frapp/flip-map.ts`);
   * what is dead of today's code goes with the sweep (#6461).
   */
  it("resolves every in-app route literal to a real route file", () => {
    const broken = collectUsages().filter(
      (usage) =>
        !validHrefs.has(usage.href) &&
        !(
          /^\.\.\/(lib|components)\//.test(usage.file) &&
          isOldRoute(usage.href.replace(/\/\([^)]+\)/g, "") || "/")
        ),
    );

    expect(
      broken,
      `Unresolvable route literals (the route file was renamed or deleted):\n${broken
        .map((b) => `  ${b.file} -> ${b.href}`)
        .join(
          "\n",
        )}\n\nKnown routes:\n  ${[...validHrefs].sort().join("\n  ")}`,
    ).toEqual([]);
  });

  /**
   * `frapp://event-details` is baked into every `.ics` file already exported to
   * a member's device calendar, so the route is a contract with data we do
   * not control (spec/ui/mobile/navigation.md, screens.md). Since the flip
   * (#6460) the flip map keeps it, opening the event's screen.
   */
  it("keeps the event-details contract", () => {
    expect(validHrefs.has("/event-details")).toBe(false);
    expect(
      arrivalOf({ pathname: "/event-details", params: { id: "e-1" } })?.path,
    ).toBe("/event?id=e-1");
    expect(validHrefs.has("/event")).toBe(true);
  });
});

/**
 * `expo-router/entry` discovers routes with a `require.context` over the whole
 * `app/` tree — `node_modules/expo-router/_ctx.ios.js` holds the live pattern,
 * and it excludes only `+api`, `+html` and `+middleware`. Every other file
 * under `app/` is a route module, so Metro walks its imports when it builds the
 * production bundle.
 *
 * #2347 put `app/(auth)/join.spec.tsx` next to the screen it tests. Metro
 * followed its `vitest` import into `node_modules/vite/dist/node/module-runner.js`,
 * whose `import(filepath)` the transform worker rejects, and the iOS production
 * build died in EAS's "Bundle JavaScript" phase with no error EAS could name.
 * Lint, `tsc` and this suite stayed green throughout, because none of them
 * bundles — which is why the rule needs a check and not just a paragraph.
 *
 * It lives here because this file already walks `app/`, and it is why
 * `isRouteFile` no longer skips `.spec.` files: nothing to skip.
 * `frapp-internal/phone/gotchas.mdx` owns the rule itself and
 * says where a screen-adjacent spec goes instead.
 */
describe("app/ is the shipped route graph", () => {
  it("holds no test files", () => {
    const tests = walk(appDir)
      .filter((file) => /\.(spec|test)\.[tj]sx?$/.test(path.basename(file)))
      .map((file) => path.relative(appDir, file))
      .sort();

    expect(
      tests,
      `Test files under app/ are route modules and ship in the production bundle:\n${tests
        .map((t) => `  app/${t}`)
        .join(
          "\n",
        )}\n\nMove each one beside the screen it tests, under frapp/ (frapp/start/invite/invite-flow.spec.tsx is the pattern). See frapp-internal/phone/gotchas.mdx.`,
    ).toEqual([]);
  });
});

/**
 * Splits a layout's source into its `<X.Screen` registrations. Split on the
 * element start rather than matching a whole element. The previous pattern
 * (`<Tabs.Screen\s+name="…"([\s\S]*?)/>`) required `name=` to be the first
 * prop and ended its options capture at the first `/>`, which is the nested
 * `<ChatGlyph />` on every visible tab. Either quirk dropped a registration
 * from this list entirely, and a dropped registration silently passes the very
 * check that exists to catch it.
 *
 * Splitting bounds each chunk at the next registration, so a chunk holds
 * exactly one registration plus the whitespace and comments trailing it, and
 * `name` may sit anywhere among the element's own attributes. `name` is read
 * only from the element's own attributes, everything up to the first nested
 * tag: a `tabBarIcon` renders a glyph component, and `<Ionicons name="home" />`
 * inside one would otherwise be picked up as the registration's name.
 */
function registrationsIn(
  layoutPath: string,
  element: "Tabs.Screen" | "Stack.Screen",
): { name: string; options: string }[] {
  return readFileSync(layoutPath, "utf8")
    .split(`<${element}`)
    .slice(1)
    .map((options) => ({
      name: /name="([^"]+)"/.exec(options.split("<")[0])?.[1],
      options,
    }))
    .filter((r): r is { name: string; options: string } => Boolean(r.name));
}

/** The route files directly in `dir`, by route name. */
function routesDirectlyIn(dir: string): string[] {
  return routeFiles
    .filter((f) => path.dirname(f) === dir)
    .map((f) => path.basename(f, ".tsx"));
}

describe("the tabs", () => {
  const tabsDir = path.join(appDir, "(app)", "(tabs)");

  it("holds a route file for each of the five tabs, and no other", () => {
    // spec/ui/mobile/navigation.md: Chapter, Chat, Calendar, Notifications,
    // Profile (#9142), registered from `TAB_KEYS`. expo-router's Tabs renders
    // every child route, registered or not (`TabsClient` leaves
    // `useOnlyUserDefinedScreens` false), so a sixth file here is a sixth
    // visible tab. A new screen goes in `app/(app)/`, on the stack.
    expect([...TAB_KEYS]).toEqual([
      "chapter",
      "chat",
      "calendar",
      "notifications",
      "profile",
    ]);
    expect(routesDirectlyIn(tabsDir).sort()).toEqual([...TAB_KEYS].sort());
    expect(readFileSync(path.join(tabsDir, "_layout.tsx"), "utf8")).toMatch(
      /TAB_KEYS\.map\(\(key\) => \(\s*<Tabs\.Screen key=\{key\} name=\{key\} \/>/,
    );
  });
});

/**
 * Every screen outside the four tabs is pushed on the stack in
 * `app/(app)/_layout.tsx`, so it slides in over the tabs and goes back by the
 * platform's own gesture (`spec/ui/mobile/navigation.md` § Going back).
 */
describe("app stack", () => {
  const appGroupDir = path.join(appDir, "(app)");
  const layout = path.join(appGroupDir, "_layout.tsx");
  const registrations = registrationsIn(layout, "Stack.Screen");

  it("gives options only to real routes", () => {
    expect(registrations.length).toBeGreaterThan(0);
    for (const { name } of registrations) {
      expect(routesDirectlyIn(appGroupDir)).toContain(name);
    }
  });

  it("never turns the back gesture off in the layout", () => {
    // A screen that must hold the swipe for a moment does it where it holds,
    // with its reason (`useHoldSwipeBack`), never for a whole route.
    expect(readFileSync(layout, "utf8")).not.toMatch(/gestureEnabled/);
  });
});
