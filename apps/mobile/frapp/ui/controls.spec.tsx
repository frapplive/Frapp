import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Text } from "react-native";
import * as Haptics from "expo-haptics";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => palette.value }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

const palette = vi.hoisted(() => ({
  value: null as null | Record<string, string>,
}));

import { CONTROL_WORDS, UNSAVED_CHANGES_WORDS } from "@repo/validation";
import { accent, color, size, space } from "@repo/theme/phone";
import { ActionBar } from "@/frapp/ui/action-bar";
import { Button } from "@/frapp/ui/button";
import { GlassTabBar } from "@/frapp/ui/glass-tab-bar";
import {
  LongPress,
  type MenuEntry,
  menuPosition,
  MoreMenu,
} from "@/frapp/ui/menu";
import { FrappUi } from "@/frapp/ui/provider";
import { useUnsavedGuard } from "@/frapp/ui/unsaved-guard";
import { PHONE_WORDS } from "@/frapp/ui/words";
import { drawnSymbol } from "@/test/symbols";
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

  it("the action bar's commit is felt too", async () => {
    const onPress = vi.fn();
    await draw(<ActionBar main={{ label: "Take attendance", onPress }} />);
    act(() => pressable("Take attendance").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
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

  it("with the thing to head it, a long press opens the same rows as a sheet", async () => {
    await draw(
      <LongPress
        label="Bylaws"
        head={<Text>Bylaws, the file</Text>}
        entries={[{ label: "Copy link", icon: "link", onSelect: vi.fn() }]}
      >
        <Text>Bylaws</Text>
      </LongPress>,
    );
    act(() =>
      pressable("Bylaws").props.onLongPress({
        nativeEvent: { pageX: 10, pageY: 10 },
      }),
    );
    expect(texts()).toContain("Bylaws, the file");
    expect(pressable("Copy link").props.accessibilityRole).toBe("menuitem");
    // The sheet's own scrim, not a menu floating at the finger.
    expect(
      tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.accessibilityViewIsModal === true &&
          node.props.accessibilityLabel === "Bylaws",
      ),
    ).toHaveLength(1);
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

describe("the tab bar", () => {
  const tabs = [
    { key: "chat", label: "Chat", symbol: "chat" },
    { key: "calendar", label: "Calendar", symbol: "calendar" },
    { key: "messages", label: "Messages", symbol: "messages" },
    { key: "profile", label: "Profile", symbol: "profile" },
  ] as const;

  it("puts the tab you are on on the grey lens, its word in the chapter's colour, and only that one", async () => {
    palette.value = {
      "--accent-primary": "#111111",
      "--accent-hover": "#222222",
      "--accent-ring": "#333333",
      "--accent-subtle-bg": "#444444",
      "--accent-border": "#555555",
      "--accent-text": "#666666",
      "--accent-on-primary": "#777777",
    };
    const real = await vi.importActual<
      typeof import("@repo/chapter-theme/accent-vars")
    >("@repo/chapter-theme/accent-vars");
    palette.value = real.readChapterAccent(palette.value) as never;
    await draw(
      <GlassTabBar
        tabs={tabs}
        current="calendar"
        onTab={vi.fn()}
        onPlus={vi.fn()}
      />,
    );
    expect(pressable("Calendar").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(drawnStyle(pressable("Calendar")).backgroundColor).toBe(color.held);
    expect(drawnStyle(pressable("Chat")).backgroundColor).toBeUndefined();
    const word = (label: string) =>
      pressable(label)
        .findAllByType(Text)
        .find((t) => t.props.children === label)!;
    expect(flatStyle(word("Calendar").props.style).color).toBe("#666666");
    expect(flatStyle(word("Chat").props.style).color).toBe(color.textMuted);
    const glyph = (label: string) => drawnSymbol(pressable(label));
    expect(glyph("Calendar").color).toBe("#666666");
    expect(glyph("Chat").color).toBe(color.textMuted);
    // The lens fills its slot an even step inside the bar.
    const bar = pressable("Calendar").parent!;
    expect(flatStyle(bar.props.style)).toMatchObject({
      paddingHorizontal: space[1],
    });
    expect(pressable("Chat").props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it("draws the house gold until a chapter's palette is there", async () => {
    await draw(<GlassTabBar tabs={tabs} current="chat" onTab={vi.fn()} />);
    const word = pressable("Chat")
      .findAllByType(Text)
      .find((t) => t.props.children === "Chat")!;
    expect(flatStyle(word.props.style).color).toBe(accent.text);
  });

  it("wears a tab's count, says it, and draws nothing at zero", async () => {
    await draw(
      <GlassTabBar
        tabs={[
          { ...tabs[0], count: { value: 120, spoken: "120 pings" } },
          { ...tabs[1], count: { value: 0, spoken: "0 due" } },
        ]}
        current="chat"
        onTab={vi.fn()}
      />,
    );
    const counts = tree!.root.findAll(
      (node) => node.props.testID === "unread-count",
    );
    expect(counts).toHaveLength(1);
    expect(texts()).toContain("99+");
    expect(pressable("Chat, 120 pings")).toBeTruthy();
    // Large text stops at 1.3x, so the count can't be pushed out of the pill.
    const word = pressable("Chat, 120 pings")
      .findAllByType(Text)
      .find((t) => t.props.children === "Chat")!;
    expect(word.props.maxFontSizeMultiplier).toBe(1.3);
    expect(pressable("Calendar")).toBeTruthy();
  });

  it("keeps the count on its own symbol's corner, inside its tab", async () => {
    // Paul's iPhone, 2026-12-19: a percentage put Calendar's count past its
    // tab, under the Messages tab beside it, where it read as Messages'.
    await draw(
      <GlassTabBar
        tabs={[tabs[0], { ...tabs[1], count: { value: 3, spoken: "3 due" } }]}
        current="chat"
        onTab={vi.fn()}
      />,
    );
    let corner = tree!.root.find(
      (node) => node.props.testID === "unread-count",
    );
    while (flatStyle(corner.props.style)?.position !== "absolute") {
      corner = corner.parent!;
    }
    let holder = corner.parent!;
    while (!flatStyle(holder.props.style)?.width) holder = holder.parent!;
    const box = flatStyle(holder.props.style);
    const place = flatStyle(corner.props.style);
    expect(box).toMatchObject({
      width: size.iconLarge,
      height: size.iconLarge,
    });
    expect(typeof place.left).toBe("number");
    expect(place.left).toBeGreaterThan(0);
    expect(place.left).toBeLessThan(size.iconLarge);
  });

  it("draws the plus only when it opens something", async () => {
    await draw(<GlassTabBar tabs={tabs} current="chat" onTab={vi.fn()} />);
    expect(
      tree!.root.findAllByProps({ accessibilityLabel: PHONE_WORDS.plus }),
    ).toEqual([]);
    const onPlus = vi.fn();
    await act(async () => tree!.unmount());
    await draw(
      <GlassTabBar
        tabs={tabs}
        current="chat"
        onTab={vi.fn()}
        onPlus={onPlus}
      />,
    );
    act(() => pressable(PHONE_WORDS.plus).props.onPress());
    expect(onPlus).toHaveBeenCalledTimes(1);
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
