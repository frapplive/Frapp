import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SCREENLESS_ROUTES } from "./screenless-routes";

/**
 * Every pushed screen has a visible way back (rulebook § 8, Paul 2026-11-20:
 * "no way for me to x out or to go back"). Swipe back is a shortcut; the back
 * row or a close glyph is what people see. This walks every route in
 * `app/(app)` outside the tabs and fails a new one until the route file, or a
 * component it imports, draws one: `ScreenShell`'s `back`, a back row, the
 * glass close button, or the back and close glyphs.
 */

const APP = path.resolve(__dirname, "../app/(app)");
const ROOT = path.resolve(__dirname, "..");

const BACK_CONTROL =
  /\bback=\{|PinnedBackRow|<BackRow\b|GlassCloseButton|BackGlyph|CloseGlyph/;

/** Routes that draw no screen of their own, and why. */
const NO_SCREEN = SCREENLESS_ROUTES;

function importedComponents(source: string): string[] {
  const files: string[] = [];
  for (const [, spec] of source.matchAll(/from "@\/(components\/[^"]+)"/g)) {
    for (const ext of [".tsx", ".ts", "/index.tsx"]) {
      const file = path.join(ROOT, `${spec}${ext}`);
      if (existsSync(file)) {
        files.push(file);
        break;
      }
    }
  }
  return files;
}

const SCREENS = readdirSync(APP)
  .filter((name) => name.endsWith(".tsx") && !name.startsWith("_"))
  .map((name) => name.replace(/\.tsx$/, ""))
  .filter((name) => !(name in NO_SCREEN));

describe("every pushed phone screen has a way back", () => {
  it("finds the screens", () => {
    expect(SCREENS.length).toBeGreaterThan(20);
  });

  // An exemption holds only while the route really draws nothing: a route
  // listed above that grows a screen (`ScreenShell`) is checked like any
  // other, so a forgotten entry can't hide a screen with no way back.
  it.each(Object.keys(NO_SCREEN))("%s still draws no screen", (name) => {
    const source = readFileSync(path.join(APP, `${name}.tsx`), "utf8");
    expect(source).not.toMatch(/\bScreenShell\b/);
  });

  it.each(SCREENS)("%s draws a back row or a close", (name) => {
    const source = readFileSync(path.join(APP, `${name}.tsx`), "utf8");
    const drawn =
      BACK_CONTROL.test(source) ||
      importedComponents(source).some((file) =>
        BACK_CONTROL.test(readFileSync(file, "utf8")),
      );
    expect(drawn).toBe(true);
  });
});

/**
 * The new tree's routes (`app/(app)/(frapp)`, the UI cutover) are not walked
 * above: that walk reads one folder, and looks for the current app's back
 * row and close button, which a new screen can't import
 * (`spec/ui/cutover.md` § The fence). The new tree has no back control of its
 * own until Stage 1 builds its components. Until the walk can look for that
 * one, a new route is named here with what its stage owes this rule, or
 * fails.
 */
const NEW_TREE = path.join(APP, "(frapp)");

const NEW_TREE_OWES: Readonly<Record<string, string>> = {
  "x/messages":
    "Stage 0's empty pane, and a tab of the new shell: nothing is under it " +
    "to go back to. Its header's Current Frapp leaves the preview. Stage 2, " +
    "which builds Messages, removes this line; the first pushed screen in " +
    "the new tree teaches this walk the new back row instead of joining it.",
  "x/glass-test":
    "The glass test (#3545): a temporary screen with its own Back in its " +
    "glass header. Deleted once #3545 has its answer, and this line with it.",
};

/** Each route file under the new tree, as its path without the extension. */
function newTreeRoutes(dir: string = NEW_TREE, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return newTreeRoutes(
        path.join(dir, entry.name),
        `${prefix}${entry.name}/`,
      );
    }
    return entry.name.endsWith(".tsx") && !entry.name.startsWith("_")
      ? [`${prefix}${entry.name.replace(/\.tsx$/, "")}`]
      : [];
  });
}

const NEW_TREE_ROUTES = newTreeRoutes();

describe("every new-tree phone screen is walked, or named with what it owes", () => {
  it("finds the new tree's routes", () => {
    expect(NEW_TREE_ROUTES.length).toBeGreaterThan(0);
  });

  it.each(NEW_TREE_ROUTES)("%s is named with what its stage owes", (route) => {
    expect(
      NEW_TREE_OWES[route],
      `${route} is a new-tree route this walk can't check yet. Teach the ` +
        "walk the new tree's back control, or name the route in " +
        "NEW_TREE_OWES with what its stage must add.",
    ).toBeTruthy();
  });

  it.each(Object.keys(NEW_TREE_OWES))("%s is still a route", (route) => {
    expect(NEW_TREE_ROUTES).toContain(route);
  });
});
