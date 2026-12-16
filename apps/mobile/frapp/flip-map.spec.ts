import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { BUILT_SETTINGS_PAGES } from "@repo/hooks/settings-pages";
import {
  AUTH_FLIP_MAP,
  PHONE_FLIP_MAP,
  STILL_BUILDING,
  STILL_OWED,
} from "./flip-map";
import { SHELL_PATHS } from "./shell/places";

/**
 * Every legacy phone screen has a home in the new tree (cutover 3H step 6,
 * #7698; #6458's acceptance). Walks every screen under `app/(app)` outside
 * the new tree's `(frapp)` against `PHONE_FLIP_MAP`, and every target
 * against the screens under `(frapp)/x` (joining's under `(auth)` too).
 *
 * The flip PR (#6460) can land only when `STILL_BUILDING` is empty: each
 * entry there names the issue that builds its screen, and that issue's PR
 * turns its entry into `opens`.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(here, "../app/(app)");
const NEW_TREE = path.join(APP, "(frapp)");

/** Each screen file's route under `dir`: groups add no segment, `index` none. */
function screensUnder(dir: string, prefix = "", skip?: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (full === skip) return [];
    if (statSync(full).isDirectory()) {
      const group = name.startsWith("(") && name.endsWith(")");
      return screensUnder(full, group ? prefix : `${prefix}/${name}`, skip);
    }
    if (
      !name.endsWith(".tsx") ||
      name.startsWith("_") ||
      name.startsWith("+")
    ) {
      return [];
    }
    const base = name.slice(0, -".tsx".length);
    return [base === "index" ? prefix || "/" : `${prefix}/${base}`];
  });
}

/** Joining's screens, which show before sign-in (`app/(auth)/(frapp)/x`). */
const NEW_AUTH_TREE = path.resolve(here, "../app/(auth)/(frapp)");

const LEGACY = screensUnder(APP, "", NEW_TREE).sort();
const NEW_SCREENS = [...screensUnder(NEW_TREE), ...screensUnder(NEW_AUTH_TREE)];

/**
 * Whether `target` is a screen of the new tree, and, for a page of the new
 * Settings (`settingsPageRoute`), a page that is built.
 */
function isNewScreen(target: string): boolean {
  const url = new URL(target, "https://frapp.invalid");
  if (!NEW_SCREENS.includes(url.pathname)) return false;
  if (url.pathname !== SHELL_PATHS.settingsPage) return true;
  const page = url.searchParams.get("page") ?? "";
  return (BUILT_SETTINGS_PAGES as readonly string[]).includes(page);
}

describe("every legacy phone screen has a home in the new tree", () => {
  it("finds today's screens and the new tree's", () => {
    expect(LEGACY.length).toBeGreaterThan(40);
    expect(LEGACY).toContain("/");
    expect(LEGACY).toContain("/chapter-mark");
    expect(NEW_SCREENS).toContain("/x/settings-page");
    expect(LEGACY.some((route) => route.startsWith("/x"))).toBe(false);
  });

  it.each(LEGACY)("%s has an entry in PHONE_FLIP_MAP", (route) => {
    expect(PHONE_FLIP_MAP[route], `no flip entry for ${route}`).toBeDefined();
  });

  it.each(Object.keys(PHONE_FLIP_MAP))("%s in the map is a screen", (route) => {
    expect(LEGACY).toContain(route);
  });

  const entries = Object.entries(PHONE_FLIP_MAP);

  it.each(
    entries.flatMap(([route, entry]) =>
      entry.kind === "opens" ? [[route, entry.to] as const] : [],
    ),
  )("%s opens %s, a screen of the new tree", (route, to) => {
    expect(to, `${route} has no target: make it building`).not.toBe("");
    expect(isNewScreen(to), `${to} is no screen under (frapp)/x`).toBe(true);
  });

  it.each(
    entries.flatMap(([route, entry]) =>
      entry.kind === "building" ? [[route, entry] as const] : [],
    ),
  )("%s names the issue building its home", (_route, entry) => {
    expect(entry.issue).toBeGreaterThan(0);
    expect(entry.waits.length).toBeGreaterThan(10);
    if (entry.then) expect(isNewScreen(entry.then)).toBe(true);
  });

  it("owes nothing to #7713 any more", () => {
    expect(Object.values(STILL_OWED)).not.toContain(7713);
  });

  it.each(Object.entries(STILL_OWED))("%s is owed by #%i", (_key, issue) => {
    expect(issue).toBeGreaterThan(0);
  });

  it("STILL_BUILDING names screens of the map", () => {
    for (const route of STILL_BUILDING) expect(LEGACY).toContain(route);
  });
});

/**
 * Today's `app/(auth)` screens (Cutover 4.6, #6564): each opens a screen of
 * the new tree at the flip.
 */
describe("every legacy phone auth screen has a home in the new tree", () => {
  const AUTH = path.resolve(here, "../app/(auth)");
  const LEGACY_AUTH = screensUnder(AUTH, "", path.join(AUTH, "(frapp)")).sort();

  it("finds sign-in and the Terms prompt", () => {
    expect(LEGACY_AUTH).toEqual(expect.arrayContaining(["/sign-in", "/terms"]));
  });

  it.each(LEGACY_AUTH)("%s has an entry in AUTH_FLIP_MAP", (route) => {
    expect(AUTH_FLIP_MAP[route], `no flip entry for ${route}`).toBeDefined();
  });

  it.each(Object.keys(AUTH_FLIP_MAP))("%s in the map is a screen", (route) => {
    expect(LEGACY_AUTH).toContain(route);
  });

  it.each(
    Object.entries(AUTH_FLIP_MAP).flatMap(([route, entry]) =>
      entry.kind === "opens" ? [[route, entry.to] as const] : [],
    ),
  )("%s opens %s, a screen of the new tree", (_route, to) => {
    expect(isNewScreen(to), `${to} is no screen under (frapp)/x`).toBe(true);
  });
});
