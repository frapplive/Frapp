import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

/**
 * Every page of the app, for the route walks
 * (`every-page-has-a-way-back.spec.ts`, `every-page-has-an-address.spec.ts`),
 * so a new page is checked by both without being listed anywhere. Since the
 * flip (#6460) those are the new Frapp's, under `app/(frapp)`; the old app's
 * `app/(dashboard)` is gone.
 */

const APP_PAGES = path.resolve(__dirname, "../../app/(frapp)");

/** A page's address, a dynamic segment kept as written, and its file. */
export type RoutePage = { route: string; file: string };

/**
 * Each page under `dir`, with its file. A route group adds no segment to
 * the address: `(public)/withdraw` is served at `/withdraw`. A page that
 * only sends its address on (it imports Next's `redirect` or a single
 * `…Redirect` component) never draws, so the walks skip it.
 */
export function routePages(dir: string = APP_PAGES, prefix = ""): RoutePage[] {
  const out: RoutePage[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      const group = name.startsWith("(") && name.endsWith(")");
      out.push(...routePages(full, group ? prefix : `${prefix}/${name}`));
    } else if (name === "page.tsx" && !onlyRedirects(full)) {
      out.push({ route: prefix || "/", file: full });
    }
  }
  return out;
}

/** Each page's address, a dynamic segment kept as written (`/meetings/[id]`). */
export function dashboardRoutes(dir: string = APP_PAGES): string[] {
  return routePages(dir).map((page) => page.route);
}

function onlyRedirects(file: string): boolean {
  const source = readFileSync(file, "utf8");
  return /import \{[^}]*\bredirect\b[^}]*\} from "next\/navigation"|import \{ \w+Redirect \}/.test(
    source,
  );
}
