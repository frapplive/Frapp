import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, BackHandler, Keyboard, Text } from "react-native";
import * as Haptics from "expo-haptics";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => palette.value }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

const palette = vi.hoisted(() => ({
  value: null as null | Record<string, string>,
}));

import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { color, size } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import {
  heightBeside,
  LongPress,
  type MenuEntry,
  Menu,
  menuPosition,
  MoreMenu,
} from "@/frapp/ui/menu";
import { FrappUi } from "@/frapp/ui/provider";
import { useUnsavedGuard } from "@/frapp/ui/unsaved-guard";
import { flatStyle } from "@/test/flat-style";

const drawnStyle = (node: { props: { style?: unknown } }) => {
  const style = node.props.style;
  return flatStyle(
    typeof style === "function"
      ? (style as (state: { pressed: boolean }) => unknown)({ pressed: false })
      : style,
  );
};

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  await act(async () => {
    tree = create(<FrappUi>{ui}</FrappUi>);
  });
  return tree!;
};
const pressable = (label: string) =>
  tree!.root.find(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const texts = () =>
  tree!.root
    .findAllByType(Text)
    .map((node) => [node.props.children].flat().join(""));

beforeEach(() => {
  vi.mocked(Haptics.impactAsync).mockClear();
  vi.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
  palette.value = null;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
});

/** Acceptance, #6446: "Haptics on long press and on commits". */
describe("what a press feels like", () => {
  it("a commit is felt: the main action taps once, lightly, and acts", async () => {
    const onPress = vi.fn();
    await draw(<Button variant="main" label="Mark done" onPress={onPress} />);
    act(() => pressable("Mark done").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(vi.mocked(Haptics.impactAsync).mock.calls).toEqual([
      [Haptics.ImpactFeedbackStyle.Light],
    ]);
  });

  it("a quiet button is not a commit, and is not felt", async () => {
    const onPress = vi.fn();
    await draw(<Button label="More time" onPress={onPress} />);
    act(() => pressable("More time").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("a long press taps firmly and opens the menu where the finger is", async () => {
    const open = vi.fn();
    const entries: MenuEntry[] = [
      { label: "Reply", icon: "reply", onSelect: vi.fn() },
    ];
    await draw(
      <LongPress label="A message" entries={entries} onPress={open}>
        <Text>A message</Text>
      </LongPress>,
    );
    expect(tree!.root.findAllByProps({ accessibilityRole: "menu" })).toEqual(
      [],
    );
    act(() =>
      pressable("A message").props.onLongPress({
        nativeEvent: { pageX: 120, pageY: 300 },
      }),
    );
    expect(vi.mocked(Haptics.impactAsync).mock.calls).toEqual([
      [Haptics.ImpactFeedbackStyle.Medium],
    ]);
    expect(open).not.toHaveBeenCalled();
    expect(pressable("Reply").props.accessibilityRole).toBe("menuitem");
    // At the finger: the press point, as `menuPosition` places it in the
    // suite's window (402 by 874, no insets).
    const menu = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    expect(flatStyle(menu.props.style)).toMatchObject({ left: 120, top: 300 });
  });

  it("opens the same menu somewhere else for a press somewhere else", async () => {
    await draw(
      <LongPress
        label="A message"
        entries={[{ label: "Reply", icon: "reply", onSelect: vi.fn() }]}
      >
        <Text>A message</Text>
      </LongPress>,
    );
    act(() =>
      pressable("A message").props.onLongPress({
        nativeEvent: { pageX: 40, pageY: 500 },
      }),
    );
    const menu = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    expect(flatStyle(menu.props.style)).toMatchObject({ left: 40, top: 500 });
  });
});

describe("a greyed main action", () => {
  it("says why instead of acting, and is not felt as a commit", async () => {
    vi.useFakeTimers();
    const onPress = vi.fn();
    await draw(
      <Button
        variant="main"
        label="Mark done"
        unmet="Add the link first"
        onPress={onPress}
      />,
    );
    const button = pressable("Mark done");
    expect(button.props.accessibilityState).toMatchObject({ disabled: true });
    expect(button.props.accessibilityHint).toBe("Add the link first");
    // Greyed by colour, as web's is, never by its size or its place.
    expect(drawnStyle(button).backgroundColor).toBe(color.mainButtonOff);
    expect(texts()).not.toContain("Add the link first");

    act(() => button.props.onPress());
    expect(onPress).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(texts()).toContain("Add the link first");
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "Add the link first",
    );

    // The reason leaves by itself; nothing stays on screen to dismiss.
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(texts()).not.toContain("Add the link first");
  });

  it("does nothing while its request is in flight", async () => {
    const onPress = vi.fn();
    await draw(
      <Button variant="main" label="Save" pending onPress={onPress} />,
    );
    act(() => pressable("Save").props.onPress());
    expect(onPress).not.toHaveBeenCalled();
    expect(pressable("Save").props.accessibilityState).toMatchObject({
      busy: true,
    });
  });
});

describe("a quiet button held back", () => {
  it("keeps its label readable, faint rather than off (#6924)", async () => {
    await draw(<Button label="Resend" pending onPress={vi.fn()} />);
    const ink = tree!.root
      .findAllByType(Text)
      .find((node) => [node.props.children].flat().join("") === "Resend")!;
    expect(flatStyle(ink.props.style).color).toBe(color.textFaint);
    // It keeps the quiet fill (#8315): only its faint words set it apart.
    expect(drawnStyle(pressable("Resend")).backgroundColor).toBe(
      color.fillControl,
    );
  });
});

describe("the menu", () => {
  it("a row that can't be done right now does nothing and stays open", async () => {
    const forward = vi.fn();
    await draw(
      <LongPress
        label="A message"
        entries={[
          {
            label: "Forward",
            icon: "forward",
            disabled: true,
            onSelect: forward,
          },
        ]}
      >
        <Text>A message</Text>
      </LongPress>,
    );
    act(() =>
      pressable("A message").props.onLongPress({
        nativeEvent: { pageX: 10, pageY: 10 },
      }),
    );
    act(() => pressable("Forward").props.onPress());
    expect(forward).not.toHaveBeenCalled();
    expect(pressable("Forward").props.accessibilityState).toMatchObject({
      disabled: true,
    });
  });

  it("darkens what is around a thing held down, and not around one tapped", async () => {
    const box = { x: 14, y: 200, width: 374, height: 56 };
    await act(async () => {
      tree = create(
        <FrappUi>
          <LongPress
            label="Bylaws"
            entries={[{ label: "Copy link", icon: "link", onSelect: vi.fn() }]}
          >
            <Text>Bylaws</Text>
          </LongPress>
          <MoreMenu
            label="More for Bylaws"
            entries={[{ label: "Copy link", icon: "link", onSelect: vi.fn() }]}
          />
        </FrappUi>,
        {
          createNodeMock: () => ({
            measureInWindow: (
              done: (x: number, y: number, w: number, h: number) => void,
            ) => done(box.x, box.y, box.width, box.height),
          }),
        },
      );
    });
    const dark = () =>
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" && node.props.testID === "around",
      );
    const event = { nativeEvent: { pageX: 10, pageY: 210 } };
    act(() => pressable("Bylaws").props.onLongPress(event));
    expect(dark()).not.toHaveLength(0);
    act(() => pressable("Copy link").props.onPress());
    act(() => pressable("More for Bylaws").props.onPress(event));
    expect(pressable("Copy link")).toBeTruthy();
    expect(dark()).toHaveLength(0);
  });

  it("a row's own choices take the rows' place, and its first row leads back", async () => {
    const tomorrow = vi.fn();
    const own = vi.fn();
    await draw(
      <MoreMenu
        label="More for this task"
        entries={[
          {
            label: "Due date",
            icon: "calendar",
            onSelect: own,
            submenu: [
              { label: "Tomorrow", icon: "calendar", onSelect: tomorrow },
            ],
          },
          { label: "Edit", icon: "edit", onSelect: vi.fn() },
        ]}
      />,
    );
    act(() =>
      pressable("More for this task").props.onPress({
        nativeEvent: { pageX: 300, pageY: 80 },
      }),
    );
    act(() => pressable("Due date").props.onPress());
    expect(own).not.toHaveBeenCalled();
    expect(texts()).not.toContain("Edit");
    act(() => pressable(`${CONTROL_WORDS.back}, Due date`).props.onPress());
    expect(texts()).toContain("Edit");
    act(() => pressable("Due date").props.onPress());
    act(() => pressable("Tomorrow").props.onPress());
    expect(tomorrow).toHaveBeenCalledTimes(1);
    expect(texts()).not.toContain("Tomorrow");
  });

  it("the More button opens the same rows, and is not drawn for an empty menu", async () => {
    const reply = vi.fn();
    await draw(
      <MoreMenu
        label="More for this message"
        entries={[{ label: "Reply", icon: "reply", onSelect: reply }]}
      />,
    );
    act(() =>
      pressable("More for this message").props.onPress({
        nativeEvent: { pageX: 300, pageY: 80 },
      }),
    );
    act(() => pressable("Reply").props.onPress());
    expect(reply).toHaveBeenCalledTimes(1);
    await act(async () => tree!.unmount());
    await draw(<MoreMenu label="More for this message" entries={[]} />);
    expect(tree!.root.findAllByProps({ accessibilityRole: "button" })).toEqual(
      [],
    );
  });

  it("opens at the press, pulled back inside the window so no row is cut off", () => {
    const menu = { width: 236, height: 200 };
    const frame = { width: 402, height: 874 };
    const inset = { top: 60, bottom: 40, side: 14 };
    expect(menuPosition({ x: 100, y: 300 }, menu, frame, inset)).toEqual({
      left: 100,
      top: 300,
    });
    expect(menuPosition({ x: 390, y: 860 }, menu, frame, inset)).toEqual({
      left: 402 - 14 - 236,
      top: 874 - 40 - 200,
    });
    expect(menuPosition({ x: 2, y: 5 }, menu, frame, inset)).toEqual({
      left: 14,
      top: 60,
    });
  });

  // It hung from the finger, so under a name in the middle of the top it ran
  // to the screen's edge.
  it("stands under the middle of a page's name, wherever it was pressed", async () => {
    await draw(
      <Menu
        centered
        at={{ x: 250, y: 40, thing: { x: 150, y: 20, width: 102, height: 32 } }}
        entries={[{ label: "Search", icon: "search", onSelect: vi.fn() }]}
        onClose={vi.fn()}
      />,
    );
    const menu = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    expect(flatStyle(menu.props.style)).toMatchObject({
      left: 201 - size.menu / 2,
      top: 20 + 32 + 8,
    });
  });

  it("ends in the middle of a row where there is more under it", async () => {
    const entries: MenuEntry[] = ["Open", "Rename", "Move", "Delete"].map(
      (label) => ({ label, icon: "edit", onSelect: vi.fn() }),
    );
    await draw(
      <Menu at={{ x: 10, y: 10 }} entries={entries} onClose={vi.fn()} />,
    );
    const list = () => tree!.root.findByProps({ testID: "menu-rows" });
    const laid = (y: number, height: number) => ({
      nativeEvent: { layout: { x: 0, y, width: 200, height } },
    });
    const rows = list()
      .findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          typeof node.props.onLayout === "function",
      )
      .slice(-entries.length);
    act(() => {
      rows.forEach((row, at) => row.props.onLayout(laid(at * 44, 44)));
      list().props.onContentSizeChange(200, 176);
      list().props.onLayout(laid(0, 176));
    });
    // Room for all of it: nothing is cut.
    expect(flatStyle(list().props.style).maxHeight).toBeUndefined();
    // Room for exactly three: the third is cut, so the fourth is looked for.
    act(() => list().props.onLayout(laid(0, 132)));
    expect(flatStyle(list().props.style).maxHeight).toBe(110);
  });

  it("is no taller than a held thing leaves room for, down to five rows", () => {
    const five = 5 * size.controlLarge;
    // 852 tall, a row in the middle: 384 over it, 372 under it.
    expect(heightBeside({ y: 400, height: 60 }, 450, 8, 840)).toBe(384);
    expect(heightBeside({ y: 400, height: 60 }, 300, 8, 840)).toBe(300);
    // Something that fills the page leaves no room, so it is covered.
    expect(heightBeside({ y: five - 40, height: 500 }, 450, 8, 840)).toBe(450);
  });

  it("opens beside the thing held, never over it", async () => {
    const menu = { width: 236, height: 200 };
    const frame = { width: 402, height: 874 };
    const inset = { top: 60, bottom: 40, side: 14 };
    const row = (y: number) => ({
      x: 100,
      y: y + 20,
      thing: { x: 14, y, width: 374, height: 54 },
    });
    // Under it, with a gap.
    expect(menuPosition(row(300), menu, frame, inset)).toEqual({
      left: 100,
      top: 300 + 54 + 8,
    });
    // Near the foot there is no room under it, so over it.
    expect(menuPosition(row(700), menu, frame, inset)).toEqual({
      left: 100,
      top: 700 - 8 - 200,
    });
    // Dots low on the screen ask for over it, and get it while it fits.
    expect(menuPosition(row(400), menu, frame, inset, "above").top).toBe(
      400 - 8 - 200,
    );
    expect(menuPosition(row(120), menu, frame, inset, "above").top).toBe(
      120 + 54 + 8,
    );

    // A held row hands its own box over.
    const measured = (
      done: (x: number, y: number, width: number, height: number) => void,
    ) => done(14, 300, 374, 54);
    await act(async () => {
      tree = create(
        <LongPress
          label="A message"
          entries={[{ label: "Reply", icon: "reply", onSelect: vi.fn() }]}
        >
          <Text>A message</Text>
        </LongPress>,
        { createNodeMock: () => ({ measureInWindow: measured }) },
      );
    });
    act(() =>
      pressable("A message").props.onLongPress({
        nativeEvent: { pageX: 120, pageY: 320 },
      }),
    );
    const drawn = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    expect(flatStyle(drawn.props.style)).toMatchObject({ left: 120, top: 362 });
  });

  // The dots' menu covered the dots and the page's title (#6563).
  it('opens under its "..." button, never over it', async () => {
    await act(async () => {
      tree = create(
        <MoreMenu
          label="More for Setup"
          entries={[{ label: "Hide setup", icon: "hide", onSelect: vi.fn() }]}
        />,
        {
          createNodeMock: () => ({
            measureInWindow: (
              done: (x: number, y: number, w: number, h: number) => void,
            ) => done(344, 60, 44, 44),
          }),
        },
      );
    });
    act(() =>
      pressable("More for Setup").props.onPress({
        nativeEvent: { pageX: 366, pageY: 82 },
      }),
    );
    const drawn = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    expect(flatStyle(drawn.props.style)).toMatchObject({ top: 112 });
  });

  it("stands on the point when it opens above, still inside the window", () => {
    const menu = { width: 236, height: 200 };
    const frame = { width: 402, height: 874 };
    const inset = { top: 60, bottom: 40, side: 14 };
    // The composer's plus, at the foot: the menu's bottom edge meets it.
    expect(
      menuPosition({ x: 20, y: 700 }, menu, frame, inset, "above"),
    ).toEqual({ left: 20, top: 500 });
    // Too near the top to stand there: pulled down to the inset.
    expect(
      menuPosition({ x: 20, y: 150 }, menu, frame, inset, "above"),
    ).toEqual({ left: 20, top: 60 });
  });

  it("closes on a tap outside, on Android's back and on a screen reader's escape", async () => {
    const onClose = vi.fn();
    vi.mocked(BackHandler.addEventListener).mockClear();
    await draw(
      <Menu
        at={{ x: 10, y: 10 }}
        entries={[{ label: "Reply", icon: "reply", onSelect: vi.fn() }]}
        onClose={onClose}
      />,
    );
    act(() => pressable(CONTROL_WORDS.close).props.onPress());
    expect(onClose).toHaveBeenCalledTimes(1);
    const back = vi.mocked(BackHandler.addEventListener).mock.calls.at(-1)![1];
    act(() => void back({} as never));
    expect(onClose).toHaveBeenCalledTimes(2);
    const menu = tree!.root.find(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "menu",
    );
    act(() => menu.props.onAccessibilityEscape());
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("waits for the keyboard to go, so no row opens behind it", async () => {
    let hidden: (() => void) | undefined;
    vi.mocked(Keyboard.isVisible).mockReturnValue(true);
    const listen = vi
      .spyOn(Keyboard, "addListener")
      .mockImplementation((_name, listener) => {
        hidden = listener as unknown as () => void;
        return { remove: vi.fn() } as never;
      });
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "setTimeout", "clearTimeout"],
    });
    try {
      await draw(
        <LongPress
          label="A file"
          entries={[{ label: "Move", icon: "folder", onSelect: vi.fn() }]}
        >
          <Text>A file</Text>
        </LongPress>,
      );
      act(() =>
        pressable("A file").props.onLongPress({
          nativeEvent: { pageX: 120, pageY: 320 },
        }),
      );
      expect(texts()).not.toContain("Move");
      act(() => {
        hidden?.();
        vi.advanceTimersByTime(100);
      });
      expect(texts()).toContain("Move");
    } finally {
      vi.mocked(Keyboard.isVisible).mockReturnValue(false);
      listen.mockRestore();
    }
  });

  it("a row closes the menu and then acts", async () => {
    const reply = vi.fn();
    await draw(
      <LongPress
        label="A message"
        entries={[{ label: "Reply", icon: "reply", onSelect: reply }]}
      >
        <Text>A message</Text>
      </LongPress>,
    );
    act(() =>
      pressable("A message").props.onLongPress({
        nativeEvent: { pageX: 10, pageY: 10 },
      }),
    );
    act(() => pressable("Reply").props.onPress());
    expect(reply).toHaveBeenCalledTimes(1);
    expect(tree!.root.findAllByProps({ accessibilityRole: "menu" })).toEqual(
      [],
    );
  });
});

describe("closing a form with changes not saved", () => {
  function Form({
    changed,
    onLeave,
  }: {
    changed: boolean;
    onLeave: () => void;
  }) {
    const guard = useUnsavedGuard({
      changed,
      line: "You changed your major and have not saved it.",
    });
    return (
      <>
        <Button label="Cancel" onPress={() => guard.attempt(onLeave)} />
        {guard.dialog}
      </>
    );
  }
  const copy = UNSAVED_CHANGES_WORDS;

  it("with nothing changed, Cancel just leaves", async () => {
    const onLeave = vi.fn();
    await draw(<Form changed={false} onLeave={onLeave} />);
    act(() => pressable("Cancel").props.onPress());
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(texts()).not.toContain(copy.title);
  });

  it("with a change it asks in the shared words, and a tap outside keeps editing", async () => {
    const onLeave = vi.fn();
    await draw(<Form changed onLeave={onLeave} />);
    act(() => pressable("Cancel").props.onPress());
    expect(onLeave).not.toHaveBeenCalled();
    expect(texts()).toEqual(
      expect.arrayContaining([
        copy.title,
        "You changed your major and have not saved it.",
        copy.keep,
        copy.discard,
      ]),
    );
    // Discard is the destructive answer: outlined like Keep editing, its
    // words in the destructive tone (R9bPhones).
    const ink = (label: string) =>
      flatStyle(pressable(label).findByType(Text).props.style).color;
    expect(ink(copy.discard)).toBe(color.bad);
    expect(ink(copy.keep)).toBe(color.text);

    act(() => pressable(CONTROL_WORDS.close).props.onPress());
    expect(onLeave).not.toHaveBeenCalled();
    expect(texts()).not.toContain(copy.title);

    act(() => pressable("Cancel").props.onPress());
    act(() => pressable(copy.discard).props.onPress());
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(texts()).not.toContain(copy.title);
  });
});
