// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

/**
 * The root layout is shared by two apps since #6447: today's, and the new
 * Frapp under `app/(frapp)`. It holds only the document and the typeface.
 * Today's app gets its providers, connection pill and toaster from
 * `CurrentAppRoot`, and its stylesheet from its own layouts and boundaries,
 * because one imported by the root would load for the new tree too.
 *
 * That moved how every page of today's app gets styled and wired, for a
 * real chapter. This spec is what holds it: every route file of today's app
 * is walked, and one that sits under no import of the stylesheet, or that
 * the root would not wrap, fails here by name.
 */
const APP_DIR = __dirname;
const NEW_TREE = "(frapp)";
const STYLESHEET_IMPORT = /import\s+["'](?:\.\.?\/)+globals\.css["']/;

/** Files Next draws something from. A `route.ts` handler draws nothing. */
const DRAWN =
  /^(page|layout|not-found|error|global-error|loading|template|default)\.tsx?$/;

function routeFiles(dir: string, found: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name !== NEW_TREE) routeFiles(full, found);
    } else if (DRAWN.test(name)) {
      found.push(path.relative(APP_DIR, full));
    }
  }
  return found.sort();
}

const source = (file: string) => readFileSync(path.join(APP_DIR, file), "utf8");
const importsStylesheet = (file: string) =>
  STYLESHEET_IMPORT.test(source(file));

/** The layouts above a route file, nearest first, the root's left out. */
function layoutsAbove(file: string): string[] {
  const layouts: string[] = [];
  let dir = path.dirname(file);
  while (dir !== "." && dir !== "") {
    for (const name of ["layout.tsx", "layout.ts"]) {
      const candidate = path.join(dir, name);
      try {
        statSync(path.join(APP_DIR, candidate));
        layouts.push(candidate);
      } catch {
        // No layout at this level.
      }
    }
    dir = path.dirname(dir);
  }
  return layouts;
}

/**
 * Pages that draw nothing: each only redirects, so there is nothing for a
 * stylesheet to style. Held to that below, so one that starts drawing
 * fails until it imports the stylesheet or moves under a layout that does.
 */
const ONLY_REDIRECTS = ["page.tsx", "dashboard/page.tsx"];

const ROUTE_FILES = routeFiles(APP_DIR).filter(
  // The root layout is the one file both apps share; it has its own tests.
  (file) => file !== "layout.tsx",
);

describe("every page of today's app still gets its stylesheet", () => {
  it("finds today's route files, the root's boundaries among them", () => {
    expect(ROUTE_FILES).toEqual(
      expect.arrayContaining([
        "page.tsx",
        "not-found.tsx",
        "error.tsx",
        "global-error.tsx",
        "dashboard/page.tsx",
        "(auth)/layout.tsx",
        "(dashboard)/layout.tsx",
        "(public)/layout.tsx",
        "(auth)/sign-in/page.tsx",
        "(dashboard)/chat/page.tsx",
      ]),
    );
    expect(ROUTE_FILES.some((file) => file.includes(NEW_TREE))).toBe(false);
  });

  it.each(ROUTE_FILES.filter((file) => !ONLY_REDIRECTS.includes(file)))(
    "%s imports the stylesheet, or sits under a layout that does",
    (file) => {
      const styledBy = [file, ...layoutsAbove(file)].filter(importsStylesheet);
      expect(
        styledBy,
        `${file} would draw unstyled: the root layout no longer imports ` +
          "globals.css (it would load for the new Frapp too), so the file " +
          "itself or a layout above it must.",
      ).not.toEqual([]);
    },
  );

  it.each(ONLY_REDIRECTS)("%s draws nothing: it only redirects", (file) => {
    const text = source(file);
    expect(text).toMatch(/\bredirect\(/);
    // No element is returned, so there is nothing to style.
    expect(text).not.toMatch(/return\s*\(?\s*</);
    expect(ROUTE_FILES).toContain(file);
  });

  it("keeps the stylesheet out of the root layout and out of the new tree", () => {
    expect(importsStylesheet("layout.tsx")).toBe(false);
    const newTree = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        return statSync(full).isDirectory() ? newTree(full) : [full];
      });
    for (const file of newTree(path.join(APP_DIR, NEW_TREE))) {
      expect(readFileSync(file, "utf8")).not.toMatch(/globals\.css/);
    }
  });
});

const segments = vi.hoisted(() => ({ current: [] as string[] }));
vi.mock("next/navigation", () => ({
  useSelectedLayoutSegments: () => segments.current,
}));
vi.mock("./providers", () => ({
  AppProviders: ({ children }: { children: ReactNode }) => (
    <div data-testid="current-providers">{children}</div>
  ),
}));
vi.mock("@/components/shared/connection-pill", () => ({
  ConnectionPill: () => <div data-testid="current-pill" />,
}));
vi.mock("@/components/ui/toaster", () => ({
  Toaster: () => <div data-testid="current-toaster" />,
}));

import { CurrentAppRoot, NEW_FRAPP_GROUP } from "./current-app-root";

/** What Next hands the root layout as the first segment under it. */
const TOP_LEVEL = readdirSync(APP_DIR).filter((name) =>
  statSync(path.join(APP_DIR, name)).isDirectory(),
);

function mounted(firstSegments: string[]) {
  segments.current = firstSegments;
  const view = render(
    <CurrentAppRoot>
      <p data-testid="page" />
    </CurrentAppRoot>,
  );
  const has = (id: string) => view.queryByTestId(id) !== null;
  const result = {
    page: has("page"),
    providers: has("current-providers"),
    pill: has("current-pill"),
    toaster: has("current-toaster"),
    // The page is inside the providers, not beside them.
    wrapped:
      view
        .queryByTestId("current-providers")
        ?.contains(view.queryByTestId("page")) ?? false,
  };
  view.unmount();
  return result;
}

describe("every page of today's app still gets its providers", () => {
  it("names the new tree's group as it is on disk", () => {
    expect(NEW_FRAPP_GROUP).toBe(NEW_TREE);
    expect(TOP_LEVEL).toContain(NEW_TREE);
  });

  it.each(TOP_LEVEL.filter((name) => name !== NEW_TREE))(
    "a page under %s is wrapped in the providers, with the pill and the toaster",
    (name) => {
      expect(mounted([name, "anything"])).toEqual({
        page: true,
        providers: true,
        pill: true,
        toaster: true,
        wrapped: true,
      });
    },
  );

  it.each([
    ["the root page, which has no segment", []],
    ["the not-found page", ["/_not-found"]],
    ["a route group named like the new tree but not it", ["(frapp-old)"]],
  ])("%s is wrapped too", (_name, firstSegments) => {
    expect(mounted(firstSegments).wrapped).toBe(true);
  });

  it("stands aside for the new Frapp, which mounts its own root", () => {
    expect(mounted([NEW_TREE, "x", "messages"])).toEqual({
      page: true,
      providers: false,
      pill: false,
      toaster: false,
      wrapped: false,
    });
  });

  it("loads the address afresh when a client navigation crosses between the apps", () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    try {
      segments.current = ["(dashboard)", "welcome"];
      const view = render(
        <CurrentAppRoot>
          <p data-testid="page" />
        </CurrentAppRoot>,
      );
      expect(reload).not.toHaveBeenCalled();
      segments.current = [NEW_TREE, "x", "chat"];
      view.rerender(
        <CurrentAppRoot>
          <p data-testid="page" />
        </CurrentAppRoot>,
      );
      // Neither app draws under the other while the page reloads.
      expect(view.queryByTestId("page")).toBeNull();
      expect(view.queryByTestId("current-providers")).toBeNull();
      expect(reload).toHaveBeenCalledTimes(1);
      view.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is what the root layout wraps every page in", () => {
    const layout = source("layout.tsx");
    expect(layout).toContain("<CurrentAppRoot>{children}</CurrentAppRoot>");
    // Nothing of today's app is mounted by the root itself any more.
    expect(layout).not.toMatch(/AppProviders|ConnectionPill|Toaster/);
  });
});
