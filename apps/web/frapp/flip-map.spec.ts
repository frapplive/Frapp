import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MEETING_ROUTES, STILL_BUILDING, WEB_FLIP_MAP } from "./flip-map";
import {
  LEARNED_ADDRESS_PARAMS,
  NEW_ADDRESS_ROUTES,
  NEW_FRAPP_ROUTES,
} from "./preview.js";

/**
 * Every legacy web route has a home in the new tree or a redirect for the
 * flip (cutover 3H step 6, #7698; #6458's acceptance). Walks every
 * `page.tsx` under `app/(dashboard)`, the pages that only redirect included
 * (an old link still reaches them after the flip), against `WEB_FLIP_MAP`.
 *
 * The flip PR (#6460) can land only when `STILL_BUILDING` is empty: each
 * entry there names the issue that builds its page, and that issue's PR
 * turns its entry into a `home` or a `redirect`.
 */

const DASHBOARD = path.resolve(__dirname, "../app/(dashboard)");

/** Every route under `dir`, a dynamic segment as written (`/meetings/[id]`). */
function routesUnder(dir: string, prefix = ""): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      const group = name.startsWith("(") && name.endsWith(")");
      return routesUnder(full, group ? prefix : `${prefix}/${name}`);
    }
    return name === "page.tsx" ? [prefix || "/"] : [];
  });
}

const ROUTES = routesUnder(DASHBOARD).sort();

/** Whether the new tree serves `route` at its own address. */
function servedByNewTree(route: string): boolean {
  if (MEETING_ROUTES.includes(route)) return true;
  if (fitsNewAddress(route)) return true;
  return NEW_FRAPP_ROUTES.some(
    (served) => route === served || route.startsWith(`${served}/`),
  );
}

/** Whether `route` fits a `NEW_ADDRESS_ROUTES` key, `:page` being one segment. */
function fitsNewAddress(route: string): boolean {
  const have = route.split("/");
  return Object.keys(NEW_ADDRESS_ROUTES).some((pattern) => {
    const want = pattern.split("/");
    return (
      want.length === have.length &&
      want.every(
        (part, index) =>
          part === have[index] || (part.startsWith(":") && have[index] !== ""),
      )
    );
  });
}

describe("every legacy web route has a home or a flip redirect", () => {
  it("finds today's routes, the redirect-only ones included", () => {
    expect(ROUTES.length).toBeGreaterThan(30);
    expect(ROUTES).toContain("/roles");
    expect(ROUTES).toContain("/meetings/[id]/notes");
  });

  it.each(ROUTES)("%s has an entry in WEB_FLIP_MAP", (route) => {
    expect(WEB_FLIP_MAP[route], `no flip entry for ${route}`).toBeDefined();
  });

  it.each(Object.keys(WEB_FLIP_MAP))("%s in the map is a route", (route) => {
    expect(ROUTES).toContain(route);
  });

  const entries = Object.entries(WEB_FLIP_MAP);

  it.each(entries.filter(([, entry]) => entry.kind === "home"))(
    "%s is served by the new tree at its own address",
    (route) => {
      expect(servedByNewTree(route)).toBe(true);
    },
  );

  it.each(
    entries.flatMap(([route, entry]) =>
      entry.kind === "redirect" ? [[route, entry.to] as const] : [],
    ),
  )("%s redirects to %s, a page that opens what it names", (route, to) => {
    expect(to, `${route} has no target: make it building`).not.toBe("");
    const url = new URL(to, "https://frapp.invalid");
    expect(servedByNewTree(url.pathname), `${to} isn't served`).toBe(true);
    // No chains: the target is a home, not another redirect.
    const target = WEB_FLIP_MAP[url.pathname];
    expect(target?.kind ?? "home").toBe("home");
    // An address only the new tree has (the Settings window's pages) reads
    // its own `tab`, `view` and `item`, which `oldSettingsWebPath` writes; a
    // shared address opens only what its page has learned.
    if (fitsNewAddress(url.pathname)) return;
    const learned: readonly string[] =
      (LEARNED_ADDRESS_PARAMS as Record<string, readonly string[]>)[
        url.pathname
      ] ?? [];
    for (const key of url.searchParams.keys()) {
      expect(learned, `${url.pathname} doesn't open ?${key}=`).toContain(key);
    }
  });

  it.each(
    entries.flatMap(([route, entry]) =>
      entry.kind === "building" ? [[route, entry] as const] : [],
    ),
  )("%s names the issue building its home", (_route, entry) => {
    expect(entry.issue).toBeGreaterThan(0);
    expect(entry.waits.length).toBeGreaterThan(10);
    if (entry.then) {
      const url = new URL(entry.then, "https://frapp.invalid");
      expect(servedByNewTree(url.pathname)).toBe(true);
    }
  });

  it("STILL_BUILDING lists exactly the building entries", () => {
    expect(STILL_BUILDING).toEqual(
      entries
        .filter(([, entry]) => entry.kind === "building")
        .map(([route]) => route),
    );
  });
});
