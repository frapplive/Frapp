import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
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
 * (`spec/ui/cutover.md` § The fence). Since Stage 1 (#6446) the new tree has
 * its own: the `Header` component's `lead`, a back arrow or a close. A new
 * route passes when the screen it draws (a component under `frapp/` that its
 * route file imports) hands its `Screen` a `Header` with one. A route that can't pass that
 * way is named here with what its stage owes this rule, or fails.
 *
 * The new tree's tabs (`x/(tabs)/`, #6447) are the bottom of its stack, as
 * `TAB_ROOTS` are of the current app's: nothing is under a tab to go back
 * to, so a tab owes no way back and is passed by its folder. A tab's screen
 * that draws one anyway fails, since its arrow would lead out of the tabs.
 */
const NEW_TREE = path.join(APP, "(frapp)");

const NEW_TREE_TABS = "x/(tabs)/";

const NEW_TREE_OWES: Readonly<Record<string, string>> = {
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

/**
 * Whether a source file hands a `Screen` a `Header` with a way back: the
 * element written in a `header={...}` attribute is a `<Header>` whose `lead`
 * is `"back"`, `"close"` or `"cancel"`. Read from the syntax tree, so a `Header` drawn
 * anywhere else in the file (the gallery shows samples) proves nothing, and
 * the order of the header's props doesn't matter.
 */
function handsScreenAWayBack(source: string): boolean {
  const file = ts.createSourceFile(
    "screen.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      ts.isJsxAttribute(node) &&
      node.name.getText() === "header" &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    ) {
      const drawn = node.initializer.expression;
      const opening = ts.isJsxSelfClosingElement(drawn)
        ? drawn
        : ts.isJsxElement(drawn)
          ? drawn.openingElement
          : null;
      if (opening && opening.tagName.getText() === "Header") {
        found ||= opening.attributes.properties.some(
          (attribute) =>
            ts.isJsxAttribute(attribute) &&
            attribute.name.getText() === "lead" &&
            attribute.initializer !== undefined &&
            ts.isStringLiteral(attribute.initializer) &&
            ["back", "close", "cancel"].includes(attribute.initializer.text),
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Whether a new route's screen, a `frapp/` component it imports, draws one. */
function drawsNewBackControl(route: string): boolean {
  const source = readFileSync(path.join(NEW_TREE, `${route}.tsx`), "utf8");
  return [...source.matchAll(/from "@\/(frapp\/[^"]+)"/g)].some(([, spec]) => {
    const file = path.join(ROOT, `${spec}.tsx`);
    return existsSync(file) && handsScreenAWayBack(readFileSync(file, "utf8"));
  });
}

describe("every new-tree phone screen is walked, or named with what it owes", () => {
  it("finds the new tree's routes", () => {
    expect(NEW_TREE_ROUTES.length).toBeGreaterThan(0);
  });

  it("finds the four tabs", () => {
    expect(
      NEW_TREE_ROUTES.filter((route) => route.startsWith(NEW_TREE_TABS)).sort(),
    ).toEqual(
      ["calendar", "chat", "messages", "profile"].map(
        (tab) => `${NEW_TREE_TABS}${tab}`,
      ),
    );
  });

  it.each(NEW_TREE_ROUTES.filter((route) => route.startsWith(NEW_TREE_TABS)))(
    "%s is a tab, with nothing under it to go back to",
    (route) => {
      expect(drawsNewBackControl(route)).toBe(false);
    },
  );

  it.each(NEW_TREE_ROUTES.filter((route) => !route.startsWith(NEW_TREE_TABS)))(
    "%s draws a header with a way back, or is named with what its stage owes",
    (route) => {
      expect(
        drawsNewBackControl(route) || Boolean(NEW_TREE_OWES[route]),
        `${route} is a new-tree route whose screen gives its Header no ` +
          'lead="back", "close" or "cancel". Give it one, or name the route in ' +
          "NEW_TREE_OWES with what its stage must add.",
      ).toBe(true);
    },
  );

  it("passes the gallery by its header, not by a line here", () => {
    expect(drawsNewBackControl("x/gallery")).toBe(true);
    expect(NEW_TREE_OWES).not.toHaveProperty("x/gallery");
  });

  it("does not pass a screen whose header has no way back", () => {
    expect(drawsNewBackControl("x/(tabs)/messages")).toBe(false);
  });

  it("reads the screen's own header, whatever order its props come in", () => {
    expect(
      handsScreenAWayBack(
        '<Screen header={<Header onLead={() => leave()} lead="back" />} />',
      ),
    ).toBe(true);
    expect(
      handsScreenAWayBack(
        '<Screen header={<Header title="Edit" lead="close"></Header>} />',
      ),
    ).toBe(true);
  });

  it("is not satisfied by a Header drawn somewhere else on the screen", () => {
    expect(
      handsScreenAWayBack(
        '<Screen header={<Header title="Gallery" />}>' +
          '<Header title="A sample" lead="back" /></Screen>',
      ),
    ).toBe(false);
    expect(
      handsScreenAWayBack('<Screen header={<Header lead="none" />} />'),
    ).toBe(false);
  });

  it.each(Object.keys(NEW_TREE_OWES))("%s is still a route", (route) => {
    expect(NEW_TREE_ROUTES).toContain(route);
  });
});
