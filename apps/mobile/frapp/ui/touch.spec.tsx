import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/frapp/chat/system-avatar", () => ({ systemAvatar: () => 1 }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ back: vi.fn() }) }));

import { CONTROL_WORDS } from "@repo/validation";
import { Gallery } from "@/frapp/gallery/gallery";
import { size } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Chip } from "@repo/ui/phone/chip";
import { SearchField } from "@repo/ui/phone/field";
import { Header } from "@/frapp/ui/header";
import { PickerPill } from "@repo/ui/phone/picker-pill";
import { FrappUi } from "@/frapp/ui/provider";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Choice } from "@repo/ui/phone/segments";
import { touchReach } from "@repo/ui/phone/touch";
import { flatStyle } from "@/test/flat-style";

/**
 * Nothing a finger is asked to hit answers across
 * less than 44 points (#6674). A control drawn smaller makes up the rest
 * with `hitSlop`, through `touchReach`.
 *
 * Every number here is read from what is drawn: the rendered style of the
 * control and the rendered `hitSlop`. No token is handed in as "the drawn
 * height", so a control drawn shorter than its reach assumes fails.
 *
 * What this cannot show is that the phone honours the reach where a parent
 * is drawn the control's own size; that is checked by hand on a phone.
 */

type Node = ReactTestInstance;
const isHost = (node: Node, name: string) => (node.type as unknown) === name;
const hostChildren = (node: Node): Node[] =>
  node.children.flatMap((child) =>
    typeof child === "string"
      ? []
      : typeof child.type === "string"
        ? [child]
        : hostChildren(child),
  );
const hostParent = (node: Node): Node | null => {
  let up = node.parent;
  while (up && typeof up.type !== "string") up = up.parent;
  return up;
};
const num = (value: unknown) => (typeof value === "number" ? value : 0);
const style = (node: Node) => flatStyle(node.props.style);
/** What a box's own edge and padding take from its height. */
const frame = (box: Record<string, unknown>) =>
  2 * num(box.borderWidth) +
  num(box.paddingTop ?? box.paddingVertical ?? box.padding) +
  num(box.paddingBottom ?? box.paddingVertical ?? box.padding);

/** A drawing's side: a symbol's is in its style, a scene's is a prop. */
const drawingSide = (node: Node, side: "width" | "height") =>
  num(style(node)[side] ?? node.props[side]) || null;

/**
 * How tall a node is drawn, read from its rendered style the way the layout
 * would settle it, or `null` when the style doesn't say:
 *
 * 1. its own `height`;
 * 2. the height a row stretches it to: all of a row with a set height, and
 *    at least a row's `minHeight` (a list row's press fills the row);
 * 3. what is inside it (a line of text is its line height, a symbol its
 *    size; a row is its tallest child, a column the sum), plus its own
 *    padding and edge, and never under its `minHeight`.
 */
function drawnHeight(node: Node): number | null {
  if (isHost(node, "Svg")) return drawingSide(node, "height");
  const own = style(node);
  if (isHost(node, "Text")) {
    return typeof own.lineHeight === "number" ? own.lineHeight : null;
  }
  if (typeof own.height === "number") return own.height;
  let floor = num(own.minHeight);
  const parent = hostParent(node);
  if (parent && own.alignSelf === undefined) {
    const around = style(parent);
    if (
      around.flexDirection === "row" &&
      (around.alignItems ?? "stretch") === "stretch"
    ) {
      if (typeof around.height === "number") {
        return around.height - frame(around);
      }
      floor = Math.max(floor, num(around.minHeight) - frame(around));
    }
  }
  const inside = hostChildren(node).map(drawnHeight);
  if (inside.length === 0 || inside.includes(null)) return floor || null;
  const heights = inside as number[];
  const content =
    own.flexDirection === "row"
      ? Math.max(...heights)
      : heights.reduce((sum, each) => sum + each, 0) +
        num(own.gap) * (heights.length - 1);
  return Math.max(content + frame(own), floor);
}

type Reach = { top: number; bottom: number; left: number; right: number };
/** The rendered `hitSlop`, a number or a side each, as a side each. */
function reach(node: Node): Reach {
  const slop: unknown = node.props.hitSlop;
  if (typeof slop === "number") {
    return { top: slop, bottom: slop, left: slop, right: slop };
  }
  const sides = (slop ?? {}) as Partial<Reach>;
  return {
    top: num(sides.top),
    bottom: num(sides.bottom),
    left: num(sides.left),
    right: num(sides.right),
  };
}
/** How many points, top to bottom, answer a touch. */
function answers(node: Node): number | null {
  const drawn = drawnHeight(node);
  if (drawn === null) return null;
  const { top, bottom } = reach(node);
  return drawn + top + bottom;
}
/**
 * How wide a control is drawn, where that can be read: the `width` its
 * style sets, the least it lets it be, or, for a control that is one symbol and nothing else, the
 * symbol. `null` for a control as wide as its words or its row.
 */
function drawnWidth(node: Node): number | null {
  const own = style(node);
  if (typeof own.width === "number") return own.width;
  if (typeof own.minWidth === "number") return own.minWidth;
  const inside = hostChildren(node);
  if (inside.length === 1 && isHost(inside[0], "Svg")) {
    return drawingSide(inside[0], "width");
  }
  return null;
}
/** How many points, side to side, answer a touch, where the width is read. */
function answersAcross(node: Node): number | null {
  const drawn = drawnWidth(node);
  if (drawn === null) return null;
  const { left, right } = reach(node);
  return drawn + left + right;
}

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
  return tree!;
};
const pressables = () =>
  tree!.root.findAll((node) => isHost(node, "Pressable"));
const pressable = (label: string, role?: string) =>
  tree!.root.find(
    (node) =>
      isHost(node, "Pressable") &&
      node.props.accessibilityLabel === label &&
      (role === undefined || node.props.accessibilityRole === role),
  );

afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("touchReach", () => {
  it("makes up what a short control lacks, up and down only", () => {
    expect(touchReach(36)).toEqual({ top: 4, bottom: 4, left: 0, right: 0 });
  });

  it("rounds up, so an odd height still reaches 44", () => {
    const { top, bottom } = touchReach(19);
    expect(19 + top + bottom).toBeGreaterThanOrEqual(size.touch);
  });

  it("reaches sideways for a control it is told is narrow", () => {
    expect(touchReach(20, { width: 20 })).toEqual({
      top: 12,
      bottom: 12,
      left: 12,
      right: 12,
    });
  });

  it("keeps a sideways floor for a control as wide as its words", () => {
    expect(touchReach(26, { sideways: 8 })).toMatchObject({
      left: 8,
      right: 8,
    });
  });

  it("adds nothing to a control already the touch size", () => {
    expect(touchReach(44, { width: 60 })).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
  });
});

describe("a control drawn under 44 answers a touch across 44", () => {
  it("a small button: drawn 32", async () => {
    await draw(<Button size="small" label="Discard" onPress={vi.fn()} />);
    const button = pressable("Discard");
    expect(drawnHeight(button)).toBe(32);
    expect(answers(button)).toBeGreaterThanOrEqual(size.touch);
    // Sized to its words: no sideways reach into the button beside it.
    expect(reach(button)).toMatchObject({ left: 0, right: 0 });
  });

  it("a large button is the touch size itself, with no reach", async () => {
    await draw(<Button label="Save" onPress={vi.fn()} />);
    expect(drawnHeight(pressable("Save"))).toBe(44);
    expect(pressable("Save").props.hitSlop).toBeUndefined();
  });

  it("a small icon button: drawn 32 by 32", async () => {
    await draw(
      <IconButton size="small" symbol="more" label="More" onPress={vi.fn()} />,
    );
    const button = pressable("More");
    expect(drawnHeight(button)).toBe(32);
    expect(answers(button)).toBeGreaterThanOrEqual(size.touch);
    expect(answersAcross(button)).toBeGreaterThanOrEqual(size.touch);
  });

  it.each([["small", 32]] as const)(
    "a picker's pill, %s: drawn %i",
    async (step, drawn) => {
      await draw(
        <PickerPill
          shown="Online"
          label="Status"
          size={step}
          onPress={vi.fn()}
        />,
      );
      const pill = pressable("Status, Online");
      expect(drawnHeight(pill)).toBe(drawn);
      expect(answers(pill)).toBeGreaterThanOrEqual(size.touch);
    },
  );

  it("a chip that toggles: a small control, drawn 32, and a short one keeps its sideways reach", async () => {
    await draw(<Chip label="All" onPress={vi.fn()} pressed />);
    const chip = pressable("All");
    expect(drawnHeight(chip)).toBe(size.controlSmall);
    expect(answers(chip)).toBeGreaterThanOrEqual(size.touch);
    expect(reach(chip).left).toBeGreaterThanOrEqual(8);
    expect(reach(chip).right).toBeGreaterThanOrEqual(8);
  });

  it("a picked chip's X: drawn 20 by 20", async () => {
    await draw(
      <Chip label="Jordan Ellis" onRemove={vi.fn()} removeLabel="Remove" />,
    );
    const remove = pressable("Remove");
    expect(drawnHeight(remove)).toBe(20);
    expect(answers(remove)).toBeGreaterThanOrEqual(size.touch);
    expect(answersAcross(remove)).toBeGreaterThanOrEqual(size.touch);
  });

  it.each([
    ["label", 20],
    ["meta", 19],
  ] as const)("a link in a %s line: drawn %i", async (role, drawn) => {
    await draw(<LinkButton label="Done" size={role} onPress={vi.fn()} />);
    const link = pressable("Done");
    expect(drawnHeight(link)).toBe(drawn);
    expect(answers(link)).toBeGreaterThanOrEqual(size.touch);
    // One short word keeps the sideways reach it had.
    expect(reach(link).left).toBeGreaterThanOrEqual(12);
    expect(reach(link).right).toBeGreaterThanOrEqual(12);
  });

  it("a page title's door: its chevron, drawn 16", async () => {
    await draw(<Header title="Bylaws" onTitle={vi.fn()} />);
    const chevron = pressable("Bylaws", "button");
    expect(drawnHeight(chevron)).toBe(16);
    expect(answers(chevron)).toBeGreaterThanOrEqual(size.touch);
    expect(answersAcross(chevron)).toBeGreaterThanOrEqual(size.touch);
  });

  it.each([
    ["a large choice", 40],
    ["a small choice", 28],
  ])("%s: a segment, drawn %i inside its track", async (what, drawn) => {
    const options = [
      { value: "a", label: "Schedule" },
      { value: "b", label: "Month" },
    ];
    await draw(
      <Choice
        options={options}
        value="a"
        onChange={vi.fn()}
        label="Views"
        size={what === "a large choice" ? "large" : "small"}
      />,
    );
    const segment = pressable("Month");
    expect(drawnHeight(segment)).toBe(drawn);
    const all = answers(segment)!;
    expect(all).toBeGreaterThanOrEqual(size.touch);
    // And no further: it used to answer across 52 and more.
    expect(all).toBeLessThan(size.touch + 2);
  });

  it("the search line's clear: drawn 28, and it stays out of the text", async () => {
    await draw(<SearchField value="jo" onChange={vi.fn()} />);
    const clear = pressable(CONTROL_WORDS.clearSearch);
    expect(drawnHeight(clear)).toBe(28);
    expect(answers(clear)).toBe(size.touch);
    expect(answersAcross(clear)).toBe(size.touch);
  });
});

describe("a section title that folds", () => {
  const drawFold = (folded: boolean, onFoldedChange = vi.fn()) =>
    draw(
      <SectionHeader
        title="People"
        folded={folded}
        onFoldedChange={onFoldedChange}
      />,
    );
  /** The whole line: the one Pressable a screen reader does not see. */
  const line = () =>
    tree!.root.find(
      (node) => isHost(node, "Pressable") && node.props.accessible === false,
    );

  it("takes the finger across 44, along the whole line", async () => {
    const onFoldedChange = vi.fn();
    await drawFold(false, onFoldedChange);
    expect(drawnHeight(line())).toBeLessThan(size.touch);
    expect(answers(line())).toBeGreaterThanOrEqual(size.touch);
    act(() => line().props.onPress());
    expect(onFoldedChange).toHaveBeenCalledWith(true);
  });

  it("is still a heading to a screen reader", async () => {
    await drawFold(false);
    const headings = tree!.root.findAll(
      (node) =>
        isHost(node, "Text") && node.props.accessibilityRole === "header",
    );
    expect(headings).toHaveLength(1);
    expect(headings[0].props.children).toBe("People");
    // The fold itself is no longer announced as the heading.
    expect(
      pressables().filter((node) => node.props.accessibilityRole === "header"),
    ).toEqual([]);
  });

  it.each([
    [false, true],
    [true, false],
  ])(
    "its chevron is a button named for the section; folded %s reads expanded %s",
    async (folded, expanded) => {
      const onFoldedChange = vi.fn();
      await drawFold(folded, onFoldedChange);
      const fold = pressable("People", "button");
      expect(fold.props.accessibilityState).toEqual({ expanded });
      expect(answers(fold)).toBeGreaterThanOrEqual(size.touch);
      expect(answersAcross(fold)).toBeGreaterThanOrEqual(size.touch);
      act(() => fold.props.onPress());
      expect(onFoldedChange).toHaveBeenCalledWith(!folded);
    },
  );

  it("a title that doesn't fold is a heading and nothing to press", async () => {
    await draw(<SectionHeader title="People" />);
    expect(pressables()).toEqual([]);
    expect(
      tree!.root.findAll(
        (node) =>
          isHost(node, "View") && node.props.accessibilityRole === "header",
      ),
    ).toHaveLength(1);
  });
});

/**
 * The guard: every control the gallery draws. A new control drawn under 44
 * tall with no reach, or one whose height this can't read, fails here. So
 * does a narrow one (a round button, a lone symbol) that doesn't reach 44
 * across. A control as wide as its words has no width to read, and its
 * sideways reach is checked by name above.
 */
describe("the gallery, every control on it", () => {
  const name = (node: Node) =>
    `${node.props.accessibilityRole ?? "no role"} "${
      node.props.accessibilityLabel ?? ""
    }"`;

  it.each(["Controls", "Lists", "Forms", "Layers"])(
    "%s: nothing answers a touch across less than 44, up and down or side to side",
    async (view) => {
      await draw(<Gallery />);
      const press = (role: string, says: RegExp) =>
        act(() =>
          tree!.root
            .find(
              (node) =>
                isHost(node, "Pressable") &&
                node.props.accessibilityRole === role &&
                says.test(node.props.accessibilityLabel),
            )
            .props.onPress(),
        );
      press("button", /^Gallery views/);
      press("radio", new RegExp(`^${view}$`));
      // A message's row is held anywhere on it, and has no edge to miss.
      const all = pressables().filter(
        (node) => node.props.testID !== "message-frame.row",
      );
      expect(all.length).toBeGreaterThan(0);
      const unread = all.filter((node) => answers(node) === null).map(name);
      const short = all
        .filter((node) => (answers(node) ?? size.touch) < size.touch)
        .map((node) => `${name(node)}: ${answers(node)}`);
      const narrow = all
        .filter((node) => (answersAcross(node) ?? size.touch) < size.touch)
        .map((node) => `${name(node)}: ${answersAcross(node)}`);
      expect({ unread, short, narrow }).toEqual({
        unread: [],
        short: [],
        narrow: [],
      });
    },
  );
});
