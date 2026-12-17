import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Every pushed screen has a visible way back (rulebook § 8, Paul 2026-11-20:
 * "no way for me to x out or to go back"). Swipe back is a shortcut; the
 * header's back arrow or close is what people see. This walks every route
 * in `app/(app)` and fails a new one until the screen it draws (a component
 * under `frapp/` that its route file imports) hands its `Screen` a `Header`
 * whose `lead` is a back arrow or a close. A route that can't pass that way
 * is named here with what it owes this rule, or fails.
 *
 * The tabs (`(tabs)/`, #6447) are the bottom of the stack: nothing is under
 * a tab to go back to, so a tab owes no way back and is passed by its
 * folder. A tab's screen that draws one anyway fails, since its arrow would
 * lead out of the tabs.
 */
const APP = path.resolve(__dirname, "../app/(app)");
const ROOT = path.resolve(__dirname, "..");

const TABS = "(tabs)/";

const OWES: Readonly<Record<string, string>> = {
  "glass-test":
    "The glass test (#3545): a temporary screen with its own Back in its " +
    "glass header. Deleted once #3545 has its answer, and this line with it.",
};

/** Each route file under `app/(app)`, as its path without the extension. */
function routesUnder(dir: string = APP, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      return routesUnder(path.join(dir, entry.name), `${prefix}${entry.name}/`);
    }
    return entry.name.endsWith(".tsx") && !entry.name.startsWith("_")
      ? [`${prefix}${entry.name.replace(/\.tsx$/, "")}`]
      : [];
  });
}

const ROUTES = routesUnder();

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

/** Whether a route's screen, a `frapp/` component it imports, draws one. */
function drawsBackControl(route: string): boolean {
  const source = readFileSync(path.join(APP, `${route}.tsx`), "utf8");
  return [...source.matchAll(/from "@\/(frapp\/[^"]+)"/g)].some(([, spec]) => {
    const file = path.join(ROOT, `${spec}.tsx`);
    return existsSync(file) && handsScreenAWayBack(readFileSync(file, "utf8"));
  });
}

describe("every phone screen is walked, or named with what it owes", () => {
  it("finds the routes", () => {
    expect(ROUTES.length).toBeGreaterThan(40);
  });

  it("finds the four tabs", () => {
    expect(ROUTES.filter((route) => route.startsWith(TABS)).sort()).toEqual(
      ["calendar", "chat", "messages", "profile"].map((tab) => `${TABS}${tab}`),
    );
  });

  it.each(ROUTES.filter((route) => route.startsWith(TABS)))(
    "%s is a tab, with nothing under it to go back to",
    (route) => {
      expect(drawsBackControl(route)).toBe(false);
    },
  );

  it.each(ROUTES.filter((route) => !route.startsWith(TABS)))(
    "%s draws a header with a way back, or is named with what it owes",
    (route) => {
      expect(
        drawsBackControl(route) || Boolean(OWES[route]),
        `${route} is a route whose screen gives its Header no ` +
          'lead="back", "close" or "cancel". Give it one, or name the route in ' +
          "OWES with what it must add.",
      ).toBe(true);
    },
  );

  it("passes the gallery by its header, not by a line here", () => {
    expect(drawsBackControl("gallery")).toBe(true);
    expect(OWES).not.toHaveProperty("gallery");
  });

  it("does not pass a screen whose header has no way back", () => {
    expect(drawsBackControl("(tabs)/messages")).toBe(false);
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

  it.each(Object.keys(OWES))("%s is still a route", (route) => {
    expect(ROUTES).toContain(route);
  });
});
