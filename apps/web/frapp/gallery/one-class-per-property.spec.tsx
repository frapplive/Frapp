import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type as typeRoles } from "@repo/theme/tokens";
import { Gallery } from "./gallery";
import { SHEET_SCREENS } from "./sheet/sheet";

/**
 * The new tree's `cn` joins classes and does not merge them
 * (`frapp/ui/cn.ts`): its classes are tokens, and a merge can't tell
 * `fr:text-body` (a size) from `fr:text-text` (a colour). The price is that
 * two classes for one property on one element are both applied, and the
 * stylesheet's order picks the winner, not the component. That is how a held
 * segment drew as not held while this gallery was being built.
 *
 * So every element the gallery renders is read here: under one variant, one
 * property takes one class. A component's variants are whole lists, and a
 * state swaps the list instead of adding to it.
 *
 * It reads the page at rest, and then with each kind of floating layer open
 * (a menu, a dialog, a picker's list, the month, the times), because a
 * closed layer is not in the page. The first run of this caught the month's
 * today and its picked day drawing as empty cells.
 */
const kebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const TYPE_ROLES = new Set(Object.keys(typeRoles).map(kebab));
const WEIGHTS = new Set(["light", "regular", "medium", "semibold", "bold"]);
const DISPLAYS = new Set([
  "block", "inline-block", "inline", "flex", "inline-flex", "grid", "inline-grid", "contents", "hidden",
]);
const POSITIONS = new Set(["static", "relative", "absolute", "fixed", "sticky"]);
const BACKGROUND_IMAGES = new Set(["bg-wash", "bg-chrome-glass-sheen"]);

/** The sides a padding or margin utility sets: `px` is left and right. */
function sidesOf(axis: string): readonly string[] {
  if (axis === "x") return ["left", "right"];
  if (axis === "y") return ["top", "bottom"];
  if (axis === "t") return ["top"];
  if (axis === "r") return ["right"];
  if (axis === "b") return ["bottom"];
  if (axis === "l") return ["left"];
  return ["top", "right", "bottom", "left"];
}

/** The properties one utility sets, as keys two classes may not share. */
function propertiesOf(utility: string): string[] {
  const name = utility.replace(/^-/, "");
  if (DISPLAYS.has(name)) return ["display"];
  if (POSITIONS.has(name)) return ["position"];
  const box = /^([pm])([xytrbl]?)-/.exec(name);
  if (box) return sidesOf(box[2] ?? "").map((side) => `${box[1]}-${side}`);
  if (BACKGROUND_IMAGES.has(name)) return ["background-image"];
  if (name.startsWith("bg-")) return ["background-color"];
  if (name.startsWith("text-")) {
    const rest = name.slice(5);
    if (TYPE_ROLES.has(rest)) return ["font-size"];
    if (/^(left|right|center|justify|start|end)$/.test(rest)) return ["text-align"];
    if (/^(wrap|nowrap|balance|pretty)$/.test(rest)) return ["text-wrap"];
    return ["color"];
  }
  if (name.startsWith("font-")) {
    return [WEIGHTS.has(name.slice(5)) ? "font-weight" : "font-family"];
  }
  // `border-(length:--token)` is a width read from a token, not a colour.
  if (/^border(-[trblxy])?(-\d+|-[([]length:.*)?$/.test(name)) return [`border-width${/^border-[trblxy]/.exec(name)?.[0] ?? ""}`];
  if (/^border-(solid|dashed|dotted|none)$/.test(name)) return ["border-style"];
  if (name.startsWith("border-")) return ["border-color"];
  if (name.startsWith("size-")) return ["width", "height"];
  if (name.startsWith("w-")) return ["width"];
  if (name.startsWith("h-")) return ["height"];
  for (const prefix of ["min-w-", "min-h-", "max-w-", "max-h-", "rounded-", "opacity-", "z-", "shadow-", "cursor-", "gap-x-", "gap-y-"]) {
    if (name.startsWith(prefix)) return [prefix.slice(0, -1)];
  }
  if (name.startsWith("gap-")) return ["gap-x", "gap-y"];
  return [];
}

/** `fr:hover:bg-pane` is the utility `bg-pane` under the variant `hover:`. */
function split(cls: string): { variant: string; utility: string } | null {
  if (!cls.startsWith("fr:")) return null;
  const rest = cls.slice(3);
  // A bracketed variant may hold colons: cut at the last one outside brackets.
  let depth = 0;
  let cut = -1;
  for (let i = 0; i < rest.length; i += 1) {
    const ch = rest[i];
    if (ch === "[" || ch === "(") depth += 1;
    else if (ch === "]" || ch === ")") depth -= 1;
    else if (ch === ":" && depth === 0) cut = i;
  }
  return { variant: rest.slice(0, cut + 1), utility: rest.slice(cut + 1) };
}

function conflictsIn(root: ParentNode): string[] {
  const found: string[] = [];
  for (const element of root.querySelectorAll("[class]")) {
    const taken = new Map<string, string>();
    for (const cls of element.getAttribute("class")?.split(/\s+/) ?? []) {
      const parts = split(cls);
      if (!parts) continue;
      for (const property of propertiesOf(parts.utility)) {
        const key = `${parts.variant}|${property}`;
        const first = taken.get(key);
        if (first && first !== cls) {
          found.push(`<${element.tagName.toLowerCase()}> ${first} and ${cls} (${property})`);
        } else {
          taken.set(key, cls);
        }
      }
    }
  }
  return [...new Set(found)];
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("one class per property on every element the gallery draws", () => {
  it("reads the rule the way the components write classes", () => {
    const probe = document.createElement("div");
    probe.innerHTML =
      '<i class="fr:bg-held fr:bg-transparent"></i>' +
      '<i class="fr:px-2.5 fr:pr-1"></i>' +
      '<i class="fr:text-text fr:text-bad"></i>' +
      '<i class="fr:text-body fr:text-text fr:hover:text-text-muted fr:data-[state=open]:bg-held fr:bg-pane"></i>';
    expect(conflictsIn(probe)).toEqual([
      "<i> fr:bg-held and fr:bg-transparent (background-color)",
      "<i> fr:px-2.5 and fr:pr-1 (p-right)",
      "<i> fr:text-text and fr:text-bad (color)",
    ]);
  });

  // Stage 3H's batch sheet (#7423): each screen is drawn by `?sheet=` and
  // captured as a proposed board, so it holds the same rule.
  it.each(SHEET_SCREENS.map((item) => [item.key]))("the sheet's %s screen", (key) => {
    const { container } = render(<Gallery sheet={key} />);
    expect(container.querySelector("section")).not.toBeNull();
    expect(screen.queryByRole("heading", { name: "Gallery" })).toBeNull();
    expect(conflictsIn(document.body)).toEqual([]);
  });

  it("an unknown sheet key lists the sheet's screens", () => {
    render(<Gallery sheet="index" />);
    for (const item of SHEET_SCREENS) {
      expect(screen.getByRole("link", { name: item.title })).toHaveAttribute(
        "href",
        `/gallery?sheet=${item.key}`,
      );
    }
  });

  it("the gallery at rest", () => {
    const { container } = render(<Gallery />);
    expect(container.querySelectorAll("[class]").length).toBeGreaterThan(300);
    expect(conflictsIn(document.body)).toEqual([]);
  });

  it("the gallery beside chat, where every header has folded", async () => {
    // jsdom lays nothing out: tell every header it is 576 wide.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private readonly report: (entries: unknown[]) => void) {}
        observe() {
          this.report([{ contentRect: { width: 576 } }]);
        }
        unobserve() {}
        disconnect() {}
      },
    );
    const user = userEvent.setup();
    render(<Gallery />);
    await user.click(screen.getByRole("tab", { name: "Beside chat" }));
    // The folded forms are on the page: a search symbol, and no search field.
    expect(screen.getAllByRole("button", { name: "Search" }).length).toBeGreaterThan(0);
    expect(conflictsIn(document.body)).toEqual([]);
  });

  it.each([
    ["a menu", /^More for Spring budget$/],
    ["a dialog", /^Delete this message\?$/],
    ["a popover", /^Every week on Sunday$/],
    ["a picker's list", /^Role/],
    ["the month", /^When/],
    ["the times", /^Starts/],
  ])("with %s open", async (_, name) => {
    const user = userEvent.setup();
    render(<Gallery />);
    const before = document.body.querySelectorAll("[class]").length;
    const [trigger] = screen.getAllByRole("button", { name });
    await user.click(trigger!);
    // The layer is in the page: this is not the resting gallery again.
    expect(document.body.querySelectorAll("[class]").length).toBeGreaterThan(before);
    expect(conflictsIn(document.body)).toEqual([]);
  });
});
