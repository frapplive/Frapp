import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Every pushed screen has a visible way back (Paul 2026-11-20:
 * "no way for me to x out or to go back"). Swipe back is a shortcut; Back at
 * the page's top left, or Cancel in the bar, is what people see. `Screen`
 * draws one (`way-back` in `@repo/ui`), so a screen drawn in one has it
 * without asking. This walks every route in `app/(app)` and fails a new one
 * until the screen it draws (a component under `frapp/` that its route file
 * imports) is a `Screen`, or, for a page that is not one scroll (a
 * conversation, an open file), stands in a `ConversationFrame`, a
 * `FileFrame` or a `WayBackPlace`, which draw it too. A route that can't pass that way is
 * named here with what it owes this rule, or fails.
 *
 * The tabs (`(tabs)/`, #6447) are the bottom of the stack: nothing is under
 * a tab to go back to, so a tab owes no way back and is passed by its
 * folder. A tab's screen that asks for one anyway fails, since it would lead
 * out of the tabs.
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

type Drawn = {
  /** Drawn in a `Screen`, which has the way back. */
  screen: boolean;
  /** In one of `DRAWS_IT`. */
  draws: boolean;
  /** Its `Screen` says where Back goes or what it does. */
  asks: boolean;
};

/** What draws the way back itself, around a page that is not one scroll. */
const DRAWS_IT = ["ConversationFrame", "FileFrame", "WayBackPlace"];

const LEAVES = ["backTo", "onBack", "onCancel"];

/** What a source file draws, read from the syntax tree. */
function drawnBy(source: string): Drawn {
  const file = ts.createSourceFile(
    "screen.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const drawn: Drawn = { screen: false, draws: false, asks: false };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      const name = node.tagName.getText();
      const given = (attribute: string) =>
        node.attributes.properties.find(
          (each): each is ts.JsxAttribute =>
            ts.isJsxAttribute(each) && each.name.getText() === attribute,
        )?.initializer;
      if (name === "Screen") {
        drawn.screen = true;
        const bar = given("bar")?.getText() ?? "";
        drawn.asks ||= LEAVES.some((leave) => bar.includes(`${leave}:`));
      }
      drawn.draws ||= DRAWS_IT.includes(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return drawn;
}

/** What a route's screens, the `frapp/` components it imports, draw. */
function drawnOn(route: string): Drawn[] {
  const source = readFileSync(path.join(APP, `${route}.tsx`), "utf8");
  return [...source.matchAll(/from "@\/(frapp\/[^"]+)"/g)].flatMap(
    ([, spec]) => {
      const file = path.join(ROOT, `${spec}.tsx`);
      return existsSync(file) ? [drawnBy(readFileSync(file, "utf8"))] : [];
    },
  );
}

const hasWayBack = (route: string) =>
  drawnOn(route).some(({ screen, draws }) => screen || draws);

describe("every phone screen is walked, or named with what it owes", () => {
  it("finds the routes", () => {
    expect(ROUTES.length).toBeGreaterThan(40);
  });

  it("finds the four tabs", () => {
    expect(ROUTES.filter((route) => route.startsWith(TABS)).sort()).toEqual(
      ["calendar", "chapter", "chat", "profile"].map((tab) => `${TABS}${tab}`),
    );
  });

  it.each(ROUTES.filter((route) => route.startsWith(TABS)))(
    "%s is a tab, with nothing under it to go back to",
    (route) => {
      expect(drawnOn(route).some(({ asks, draws }) => asks || draws)).toBe(
        false,
      );
    },
  );

  it.each(ROUTES.filter((route) => !route.startsWith(TABS)))(
    "%s has a way back, or is named with what it owes",
    (route) => {
      expect(
        hasWayBack(route) || Boolean(OWES[route]),
        `${route} is a route whose screen is neither a Screen nor in a ` +
          `${DRAWS_IT.join(" or a ")}, which draw the way back. ` +
          "Draw it in one, or name the route in OWES with what it must add.",
      ).toBe(true);
    },
  );

  it("reads what a screen asks for, and whether it draws its way back itself", () => {
    expect(
      drawnBy("<Screen bar={{ onCancel: () => leave(), main }} />"),
    ).toEqual({ screen: true, draws: false, asks: true });
    expect(drawnBy("<Screen bar={{ main }} />").asks).toBe(false);
    expect(drawnBy("<WayBackPlace back={back} top={top} />").draws).toBe(true);
  });

  it.each(Object.keys(OWES))("%s is still a route", (route) => {
    expect(ROUTES).toContain(route);
  });
});
