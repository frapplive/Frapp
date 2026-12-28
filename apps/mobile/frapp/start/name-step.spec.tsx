import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const said = vi.hoisted(() => ({ toast: vi.fn() }));
const house = vi.hoisted(() => ({ view: {} as Record<string, unknown> }));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks")),
  useChapterAccent: () => null,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));
vi.mock("../house/house", () => ({
  useHouse: (view: Record<string, unknown>) => {
    house.view = view;
    return { arrived: true, hurry: () => undefined };
  },
}));
/** How much of the screen the keyboard has. */
const keys = vi.hoisted(() => ({ rest: 0 }));
vi.mock("@/lib/keyboard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/keyboard")>()),
  useKeyboardRoom: () => ({
    up: keys.rest > 0,
    rest: keys.rest,
    height: { get: () => keys.rest },
    open: { get: () => (keys.rest > 0 ? 1 : 0) },
  }),
}));

import { Text } from "react-native";
import { pingOf, roomOfAChapter } from "@repo/hooks/start-house";
import type { NameStepState } from "@repo/hooks/use-name-step";
import { NICKNAME_COPY, REAL_NAME_COPY, START_WORDS } from "@repo/validation";
import { flatStyle } from "@/test/flat-style";
import { pressByLabel } from "@/test/press-by-label";
import { drawnText, screenText } from "@/test/screen-text";
import { radius, size, space } from "@repo/theme/phone";
import { FrappUi } from "../ui/provider";
import type { HeldPhoto } from "./held-photo";
import { NameStep } from "./name-step";

const JOIN = "Join Kappa Tau Gamma";

/**
 * How tall something is drawn, by its own styles, since a spec lays nothing
 * out: a column adds up, a row is its tallest, and text is its lines.
 */
function tallOf(node: ReactTestInstance, width: number): number {
  const own = {
    ...flatStyle(node.props.style),
    ...flatStyle(node.props.contentContainerStyle),
  } as Record<string, number | undefined> & { flexDirection?: string };
  if ((own.position as unknown) === "absolute") return 0;
  const margin =
    (own.marginTop ?? own.marginVertical ?? 0) +
    (own.marginBottom ?? own.marginVertical ?? 0);
  if (own.height !== undefined) return own.height + margin;
  const side = own.paddingHorizontal ?? 0;
  const inside = Math.min(width, own.maxWidth ?? width) - 2 * side;
  const padding =
    (own.paddingTop ?? own.paddingVertical ?? 0) +
    (own.paddingBottom ?? own.paddingVertical ?? 0);
  let tall: number;
  if ((node.type as unknown) === "Text") {
    // Letters are about half as wide as they are tall.
    const line = (drawnText(node).length * (own.fontSize ?? 0)) / 2;
    tall = Math.max(1, Math.ceil(line / inside)) * (own.lineHeight ?? 0);
  } else {
    const parts = hostsIn(node);
    const row = own.flexDirection === "row";
    const each = parts.map((part) =>
      tallOf(part, row ? inside / parts.length : inside),
    );
    tall = row
      ? Math.max(0, ...each)
      : each.reduce((sum, one) => sum + one, 0) +
        (own.gap ?? 0) * Math.max(0, parts.length - 1);
  }
  return Math.max(own.minHeight ?? 0, tall + padding) + margin;
}

/** What is drawn straight inside it. */
function hostsIn(node: ReactTestInstance): ReactTestInstance[] {
  return node.children.flatMap((child) =>
    typeof child === "string"
      ? []
      : typeof child.type === "string"
        ? [child]
        : hostsIn(child),
  );
}

/** The name step's screen; what it holds is `use-name-step.spec.ts`'s. */
describe("who you are", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const onAction = vi.fn();
  const pick = vi.fn();
  const type = vi.fn();
  const leaveBox = vi.fn();
  /** What each box is when a ref reaches it. */
  const nodes: Record<string, { focus: () => void }> = {
    [REAL_NAME_COPY.firstLabel]: { focus: vi.fn() },
    [REAL_NAME_COPY.lastLabel]: { focus: vi.fn() },
  };

  const draw = ({
    named,
    photo,
    ...step
  }: {
    named?: Partial<NameStepState>;
    photo?: Partial<HeldPhoto>;
  } & Partial<
    Omit<Parameters<typeof NameStep>[0], "named" | "photo">
  > = {}) => {
    act(() => {
      tree = create(
        <FrappUi>
          <NameStep
            named={
              {
                known: true,
                asks: true,
                ready: true,
                unfinished: null,
                name: { first: "Casey", last: "Rowe" },
                shown: "Casey Rowe",
                photo: null,
                failure: null,
                readAgain: null,
                keepOld: null,
                lineFor: () => null,
                type,
                leaveBox,
                ...named,
              } as unknown as NameStepState
            }
            photo={
              {
                picking: false,
                picked: false,
                print: null,
                pick,
                ...photo,
              } as unknown as HeldPhoto
            }
            room={(you) => roomOfAChapter({ name: "Kappa Tau Gamma" }, { you })}
            action={JOIN}
            onAction={onAction}
            {...step}
          />
        </FrappUi>,
        {
          createNodeMock: ({ props }) =>
            nodes[
              (props as { accessibilityLabel?: string }).accessibilityLabel ??
                ""
            ] ?? null,
        },
      );
    });
    return screenText(tree!);
  };
  const box = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === label,
    ).props;

  beforeEach(() => {
    vi.clearAllMocks();
    keys.rest = 0;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("asks for a first and a last name, and does what its button says", async () => {
    const words = draw();
    expect(words).toContain(START_WORDS.nameTitle);
    act(() => box(REAL_NAME_COPY.firstLabel).onChangeText("Cassandra"));
    expect(type).toHaveBeenCalledWith("first", "Cassandra");
    act(() => box(REAL_NAME_COPY.lastLabel).onBlur());
    expect(leaveBox).toHaveBeenCalledWith("last");
    await press(JOIN);
    act(() => box(REAL_NAME_COPY.lastLabel).onSubmitEditing());
    expect(onAction).toHaveBeenCalledTimes(2);
  });

  describe("typing it, with the keyboard up (#8872)", () => {
    it("goes from the first name to the last without letting it down", () => {
      draw();
      const first = box(REAL_NAME_COPY.firstLabel);
      // Any other answer to Next blurs the box, and the keyboard goes with it.
      expect(first.submitBehavior).toBe("submit");
      act(() => first.onSubmitEditing());
      expect(nodes[REAL_NAME_COPY.lastLabel]!.focus).toHaveBeenCalledTimes(1);
      expect(onAction).not.toHaveBeenCalled();
    });

    it("goes back to a first name that is still to give, and stays at a last one that is", () => {
      const ends = () => box(REAL_NAME_COPY.lastLabel);
      draw({ named: { ready: false, unfinished: "first" } });
      expect(ends().submitBehavior).toBe("submit");
      act(() => ends().onSubmitEditing());
      expect(leaveBox).toHaveBeenCalledWith("last");
      expect(nodes[REAL_NAME_COPY.firstLabel]!.focus).toHaveBeenCalledTimes(1);
      act(() => tree!.unmount());

      draw({ named: { ready: false, unfinished: "last" } });
      act(() => ends().onSubmitEditing());
      expect(nodes[REAL_NAME_COPY.firstLabel]!.focus).toHaveBeenCalledTimes(1);
      expect(onAction).not.toHaveBeenCalled();
    });

    it.each([
      { width: 320, height: 568, top: 20, keyboard: 253 },
      { width: 390, height: 844, top: 47, keyboard: 336 },
    ])(
      "has both boxes and the button over it at $width by $height",
      ({ width, height, top, keyboard }) => {
        keys.rest = keyboard;
        draw({ agrees: true, waiting: true, back: vi.fn() });
        const panel = tree!.root.findByType("ScrollView" as never);
        const inPanel = (label: string) =>
          panel.findAll((node) => node.props.accessibilityLabel === label);
        for (const label of [
          REAL_NAME_COPY.firstLabel,
          REAL_NAME_COPY.lastLabel,
          JOIN,
        ])
          expect(inPanel(label)).not.toHaveLength(0);
        const strip = size.touch + space[2];
        expect(tallOf(panel, width)).toBeGreaterThan(size.touch * 2);
        expect(
          top + strip + tallOf(panel, width) + space[3.5] + keyboard,
        ).toBeLessThanOrEqual(height);
      },
    );
  });

  it("fills their frame as they press, which is what moves while it is done", () => {
    draw({ waiting: true, doing: true });
    expect(house.view.you).toMatchObject({ initials: "CR", waiting: false });
  });

  it("no longer says the chapter waits on them once they have pressed Join", () => {
    const over = () =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "View" &&
          node.props.importantForAccessibility !== undefined &&
          node.children.some(
            (child) =>
              typeof child !== "string" &&
              child.props.accessibilityRole === "header",
          ),
      );
    draw({ waiting: true });
    expect(flatStyle(over().props.style).opacity).toBeUndefined();
    expect(over().props.accessibilityElementsHidden).toBe(false);
    draw({ waiting: true, doing: true });
    expect(flatStyle(over().props.style).opacity).toBe(0);
    expect(over().props.accessibilityElementsHidden).toBe(true);
    // Setting up a chapter, nothing said it was waiting: its title stays.
    draw({ doing: true });
    expect(over().props.accessibilityElementsHidden).toBe(false);
  });

  it("puts them in their frame over the fire, waiting for them on an invite", () => {
    draw({ photo: { print: "data:image/jpeg;base64,AAAA" }, waiting: true });
    expect(house.view.you).toEqual({
      initials: "CR",
      photo: "data:image/jpeg;base64,AAAA",
      waiting: true,
    });
    // Read out as one line, and drawn as a ping of them. The round corners are
    // a view's: a phone draws text inside text on a hard square.
    const heading = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "header",
    );
    expect(heading.props.accessibilityLabel).toBe(
      `${START_WORDS.waitingOn}${START_WORDS.you}`,
    );
    const { ink, tint } = pingOf(house.view.accent as string);
    const ping = heading.find(
      (node) => flatStyle(node.props.style).backgroundColor === tint,
    );
    expect(ping.type as unknown).toBe("View");
    expect(flatStyle(ping.props.style).borderRadius).toBe(radius.chip);
    expect(flatStyle(ping.findByType(Text).props.style).color).toBe(ink);
    expect(screenText(tree!)).toContain(START_WORDS.you);
  });

  it("is only their name and the button where the name is theirs already", async () => {
    const words = draw({ named: { asks: false } });
    expect(words).toContain("Casey Rowe");
    expect(
      tree!.root.findAll((node) => (node.type as unknown) === "TextInput"),
    ).toHaveLength(0);
    await press(JOIN);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("does nothing until there is a name, and says what is wrong with one", async () => {
    const words = draw({
      named: {
        ready: false,
        lineFor: (part) => (part === "last" ? REAL_NAME_COPY.notAName : null),
      },
    });
    expect(words).toContain(REAL_NAME_COPY.notAName);
    await press(JOIN);
    // The box that is wrong says so to a screen reader.
    act(() =>
      box(
        `${REAL_NAME_COPY.lastLabel}, ${REAL_NAME_COPY.notAName}`,
      ).onSubmitEditing(),
    );
    expect(onAction).not.toHaveBeenCalled();
  });

  it("holds still while it is done: nothing pressed twice, changed or left", async () => {
    draw({ doing: true, back: vi.fn() });
    expect(box(REAL_NAME_COPY.firstLabel).editable).toBe(false);
    act(() => box(REAL_NAME_COPY.lastLabel).onSubmitEditing());
    expect(onAction).not.toHaveBeenCalled();
    expect(find(START_WORDS.back)).toHaveLength(0);
    expect(find(START_WORDS.addPhoto)[0]!.props.disabled).toBe(true);
  });

  it("offers a photo quietly, and to change one that is there", async () => {
    draw();
    await press(START_WORDS.addPhoto);
    expect(pick).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
    draw({ photo: { picked: true } });
    expect(find(START_WORDS.addPhoto)).toHaveLength(0);
    act(() => tree!.unmount());
    draw({ named: { photo: "https://example.com/casey.jpg" } });
    expect(find(START_WORDS.changePhoto)).toHaveLength(1);
  });

  it("offers to keep an old name as the nickname (#8231)", async () => {
    const set = vi.fn();
    const label = NICKNAME_COPY.keepOld("Spitter");
    draw({ named: { keepOld: { label, offered: true, checked: true, set } } });
    const place = () =>
      tree!.root.findAll(
        (node) =>
          node.props.importantForAccessibility !== undefined &&
          node.props.testID !== "start-shade",
      );
    const hidden = () =>
      place().some(
        (node) =>
          node.props.importantForAccessibility === "no-hide-descendants",
      );
    await press(label);
    expect(set).toHaveBeenCalledWith(false);
    expect(hidden()).toBe(false);
    act(() => tree!.unmount());
    // Its place is there before it is, so nothing moves under their typing.
    draw({ named: { keepOld: { label, offered: false, checked: true, set } } });
    expect(screenText(tree!)).toContain(label);
    expect(hidden()).toBe(true);
  });

  it("says the Terms only where its button agrees to them", () => {
    expect(draw()).not.toContain(START_WORDS.terms.terms);
    act(() => tree!.unmount());
    expect(draw({ agrees: true })).toContain(START_WORDS.terms.terms);
  });

  it("tries again what failed: reading the account, or what the button does", () => {
    const failure = { line: "Couldn't save your name.", retry: true };
    draw({ named: { failure } });
    said.toast.mock.calls[0]![0].retry();
    expect(onAction).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
    said.toast.mockClear();
    const readAgain = vi.fn();
    draw({ named: { failure, readAgain } });
    said.toast.mock.calls[0]![0].retry();
    expect(readAgain).toHaveBeenCalledTimes(1);
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
