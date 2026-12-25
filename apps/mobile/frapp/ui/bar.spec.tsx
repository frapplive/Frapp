import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessibilityInfo,
  BackHandler,
  StyleSheet,
  Text,
  TextInput,
  type ViewStyle,
} from "react-native";
import { useReducedMotion, withTiming } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => palette.value }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

const palette = vi.hoisted(() => ({
  value: null as null | Record<string, string>,
}));

import { MainActionPlace, useTakeMainAction } from "@repo/hooks/main-action";
import { CONTROL_WORDS } from "@repo/validation";
import { accent, color, size } from "@repo/theme/phone";
import { Bar, type BarMain } from "@/frapp/ui/bar";
import { BAR_TALL } from "@/frapp/ui/bar-foot";
import {
  BarHost,
  BarPlaceContext,
  BarTeller,
  type DrawnBar,
  useBarScroll,
} from "@/frapp/ui/bar-host";
import { BarPanel } from "@/frapp/ui/bar-panel";
import { FrappUi } from "@/frapp/ui/provider";
import { PHONE_WORDS } from "@/frapp/ui/words";
import { pressNames } from "@/test/press-names";
import { drawnSymbol } from "@/test/symbols";

const flat = (style: unknown) =>
  StyleSheet.flatten(
    (typeof style === "function"
      ? (style as (state: { pressed: boolean }) => unknown)({ pressed: false })
      : style) as ViewStyle,
  ) as Record<string, unknown>;

let tree: ReactTestRenderer | undefined;
const draw = async (ui: React.ReactElement) => {
  const whole = <FrappUi>{ui}</FrappUi>;
  await act(async () => {
    if (tree) tree.update(whole);
    else tree = create(whole);
  });
};
const pressables = (label: string) =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === label,
  );
const pressable = (label: string) => {
  const [found] = pressables(label);
  if (!found) throw new Error(`Nothing to press named "${label}"`);
  return found;
};
/** Whether something over it takes it from a screen reader. */
const hidden = (label: string) => {
  let node = pressable(label).parent;
  while (node) {
    if (node.props.importantForAccessibility === "no-hide-descendants")
      return true;
    node = node.parent;
  }
  return false;
};
const box = (testID: string) =>
  flat(
    tree!.root.find(
      (node) => typeof node.type === "string" && node.props.testID === testID,
    ).props.style,
  );

beforeEach(() => {
  vi.mocked(Haptics.impactAsync).mockClear();
  palette.value = null;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

/** Draws under Reduce Motion, and says how many things moved meanwhile. */
const movesWithLessMotion = async (draws: () => Promise<void>) => {
  vi.mocked(useReducedMotion).mockReturnValue(true);
  vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
  try {
    // The setting is read as the provider mounts.
    await draws();
    vi.mocked(withTiming).mockClear();
    await draws();
    return vi.mocked(withTiming).mock.calls.length;
  } finally {
    vi.mocked(useReducedMotion).mockReturnValue(false);
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  }
};

const PLACES = [
  { key: "chat", label: "Chat", symbol: "chat" },
  { key: "calendar", label: "Calendar", symbol: "calendar" },
  { key: "messages", label: "Messages", symbol: "messages" },
  { key: "profile", label: "Profile", symbol: "profile" },
] as const;

describe("the bar", () => {
  const openIt = vi.fn();
  const onPlace = vi.fn();
  const onUnfold = vi.fn();
  const newEvent = vi.fn();
  const MAIN: BarMain = {
    label: "New event",
    symbol: "event",
    onPress: newEvent,
  };
  const bar = (props: Partial<React.ComponentProps<typeof Bar>> = {}) =>
    draw(
      <Bar
        line={{
          words: ["Ask Frapp Intelligence", "Ask"],
          label: "Ask or search",
          onPress: openIt,
        }}
        main={MAIN}
        places={PLACES}
        current="calendar"
        onPlace={onPlace}
        folded={false}
        onUnfold={onUnfold}
        {...props}
      />,
    );
  beforeEach(() => vi.clearAllMocks());

  it("marks the place someone is in by white words on the grey lens, and only that one", async () => {
    await bar();
    // The lens needs the bar's width before it knows a place's.
    act(() =>
      tree!.root
        .find(
          (node) =>
            typeof node.type === "string" && node.props.testID === "bar",
        )
        .props.onLayout({ nativeEvent: { layout: { width: 374 } } }),
    );
    expect(box("bar-lens").backgroundColor).toBe(color.held);
    const word = (label: string) =>
      pressable(label)
        .findAllByType(Text)
        .find((each) => each.props.children === label)!;
    expect(flat(word("Calendar").props.style).color).toBe(color.text);
    expect(flat(word("Chat").props.style).color).toBe(color.textMuted);
    expect(drawnSymbol(pressable("Calendar")).color).toBe(color.text);
    expect(drawnSymbol(pressable("Chat")).color).toBe(color.textMuted);
    expect(pressable("Calendar").props.accessibilityState.selected).toBe(true);
    expect(pressable("Chat").props.accessibilityState.selected).toBe(false);
    act(() => pressable("Profile").props.onPress());
    expect(onPlace.mock.calls).toEqual([["profile"]]);
  });

  it("draws the screen's button in the chapter's colour, felt as it is pressed", async () => {
    await bar();
    expect(flat(pressable("New event").props.style).backgroundColor).toBe(
      accent.primary,
    );
    act(() => pressable("New event").props.onPress());
    expect(newEvent).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("says why the button can't be used yet, and does nothing", async () => {
    await bar({ main: { ...MAIN, unmet: "You're offline." } });
    const button = pressable("New event");
    expect(button.props.accessibilityState).toEqual({ disabled: true });
    expect(button.props.accessibilityHint).toBe("You're offline.");
    act(() => button.props.onPress());
    expect(newEvent).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it("wears a place's count, says it, and draws nothing at zero", async () => {
    await bar({
      places: [
        { ...PLACES[0], count: { value: 120, spoken: "120 pings" } },
        { ...PLACES[1], count: { value: 0, spoken: "0 due" } },
      ],
    });
    expect(
      tree!.root.findAll((node) => node.props.testID === "unread-count"),
    ).toHaveLength(1);
    const chat = pressable("Chat, 120 pings");
    const word = chat
      .findAllByType(Text)
      .find((each) => each.props.children === "Chat")!;
    // Large text stops growing, so the bar keeps its one height.
    expect(word.props.maxFontSizeMultiplier).toBe(1.3);
    expect(pressable("Calendar")).toBeTruthy();
  });

  it("keeps the count on its own symbol's corner, inside its place", async () => {
    // Paul's iPhone, 2026-12-19: a percentage put Calendar's count past its
    // tab, under the Messages tab beside it, where it read as Messages'.
    await bar({
      places: [{ ...PLACES[1], count: { value: 3, spoken: "3 due" } }],
    });
    let corner = pressable("Calendar, 3 due").find(
      (node) => node.props.testID === "unread-count",
    );
    while (flat(corner.props.style)?.position !== "absolute") {
      corner = corner.parent!;
    }
    let holder = corner.parent!;
    while (!flat(holder.props.style)?.width) holder = holder.parent!;
    expect(flat(holder.props.style)).toMatchObject({
      width: size.iconLarge,
      height: size.iconLarge,
    });
    const { left } = flat(corner.props.style) as { left: number };
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(size.iconLarge);
  });

  it("folds to one row: where you are, the line, and the button", async () => {
    await bar();
    expect(box("bar").height).toBe(BAR_TALL);
    expect(hidden("Calendar")).toBe(false);
    expect(hidden(PHONE_WORDS.showPlaces("Calendar"))).toBe(true);

    await bar({ folded: true });
    expect(box("bar").height).toBe(size.barRow);
    expect(hidden("Calendar")).toBe(true);
    expect(hidden("New event")).toBe(false);
    expect(hidden(PHONE_WORDS.showPlaces("Calendar"))).toBe(false);
    act(() => pressable(PHONE_WORDS.showPlaces("Calendar")).props.onPress());
    expect(onUnfold).toHaveBeenCalledTimes(1);
  });

  it("waits below the screen's edge, out of reach, while it is away", async () => {
    await bar({ away: true });
    const [{ translateY }] = box("bar").transform as [{ translateY: number }];
    expect(translateY).toBeGreaterThan(BAR_TALL);
    expect(hidden("Calendar")).toBe(true);
    expect(hidden("New event")).toBe(true);
  });

  it("writes the line shorter where the whole of it doesn't fit, never cut", async () => {
    await bar();
    const said = () =>
      pressable("Ask or search")
        .findAllByType(Text)
        .map((each) => each.props.children);
    // Each is drawn once, and once more out of sight to be measured.
    expect(said()).toEqual([
      "Ask Frapp Intelligence",
      "Ask Frapp Intelligence",
    ]);
    const [room, needs] = pressable("Ask or search").findAll(
      (node) => typeof node.type === "string" && !!node.props.onLayout,
    );
    act(() => {
      room!.props.onLayout({ nativeEvent: { layout: { width: 90 } } });
      needs!.props.onLayout({ nativeEvent: { layout: { width: 160 } } });
    });
    expect(said()).toEqual(["Ask", "Ask Frapp Intelligence"]);
    // Every copy stops growing where the rest of the bar's words do.
    for (const each of pressable("Ask or search").findAllByType(Text))
      expect(each.props.maxFontSizeMultiplier).toBe(1.3);
    act(() => pressable("Ask or search").props.onPress());
    expect(openIt).toHaveBeenCalledTimes(1);
  });

  it("leaves the symbol to say it where its one word doesn't fit", async () => {
    await bar({
      line: {
        words: ["Search", null],
        symbol: "search",
        label: "Search",
        onPress: openIt,
      },
    });
    const line = () => pressable("Search");
    const [room, needs] = line().findAll(
      (node) => typeof node.type === "string" && !!node.props.onLayout,
    );
    act(() => {
      room!.props.onLayout({ nativeEvent: { layout: { width: 40 } } });
      needs!.props.onLayout({ nativeEvent: { layout: { width: 58 } } });
    });
    // Only the copy it is measured by is left.
    expect(line().findAllByType(Text)).toHaveLength(1);
    expect(drawnSymbol(line())).toBeTruthy();
  });

  it("holds what was left half typed, in the ink of something written", async () => {
    await bar({
      line: {
        words: ["Search", null],
        typed: "banquet",
        label: "Search",
        onPress: openIt,
      },
    });
    const line = pressable("Search");
    const [word] = line.findAllByType(Text);
    expect(word!.props.children).toBe("banquet");
    expect(flat(word!.props.style).color).toBe(color.text);
    expect(line.props.accessibilityValue).toEqual({ text: "banquet" });
  });

  it("moves as it folds, and only changes for someone who asked for less motion", async () => {
    await bar();
    vi.mocked(withTiming).mockClear();
    await bar({ folded: true });
    expect(withTiming).toHaveBeenCalled();
    act(() => tree?.unmount());
    tree = undefined;
    let folded = true;
    const moves = await movesWithLessMotion(async () => {
      folded = !folded;
      await bar({ folded, away: folded, current: folded ? "chat" : "profile" });
    });
    expect(moves).toBe(0);
    expect(box("bar").height).toBe(size.barRow);
  });

  it("names every press for the record of them", async () => {
    await bar();
    expect(pressNames(tree!.root)).toEqual([
      "Show places",
      "Bar line",
      "New event",
      "chat tab",
      "calendar tab",
      "messages tab",
      "profile tab",
    ]);
  });
});

describe("the bar over the screens", () => {
  let drawn: DrawnBar | null = null;
  let scrolled: ReturnType<typeof useBarScroll> = null;
  const host = (children: React.ReactNode) =>
    draw(
      <BarHost
        draw={(bar) => {
          drawn = bar;
          return null;
        }}
      >
        {children}
      </BarHost>,
    );
  function List() {
    scrolled = useBarScroll();
    return null;
  }
  const tab = (place: string, main: BarMain | null = null) => (
    <BarPlaceContext key={place} value={place}>
      <BarTeller main={main} />
      <List />
    </BarPlaceContext>
  );
  const main = (label: string, onPress = vi.fn()): BarMain => ({
    label,
    symbol: "event",
    onPress,
  });
  beforeEach(() => {
    drawn = null;
    scrolled = null;
  });

  it("draws none until a screen asks for it", async () => {
    await host(null);
    expect(drawn).toBeNull();
  });

  it("takes the button of the screen in front, and presses its newest handler", async () => {
    const before = vi.fn();
    const after = vi.fn();
    await host(tab("calendar", main("New event", before)));
    expect(drawn).toMatchObject({ place: "calendar", away: false });
    const told = drawn!.main;
    // The same words with a new function is nothing new to the bar.
    await host(tab("calendar", main("New event", after)));
    expect(drawn!.main).toBe(told);
    drawn!.main!.onPress();
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
    await host(tab("calendar", main("New task")));
    expect(drawn!.main!.label).toBe("New task");
  });

  it("goes away as it was under a screen without one, and comes back", async () => {
    await host(tab("calendar", main("New event")));
    await host(<BarTeller main={null} />);
    expect(drawn).toMatchObject({ place: "calendar", away: true });
    expect(drawn!.main!.label).toBe("New event");
    await host(tab("calendar", main("New event")));
    expect(drawn!.away).toBe(false);
  });

  it("steps the button aside while an empty screen draws the same one", async () => {
    function Empty({ on }: { on: boolean }) {
      useTakeMainAction(on);
      return null;
    }
    const page = (empty: boolean) => (
      <BarPlaceContext value="calendar">
        <MainActionPlace>
          <BarTeller main={main("New event")} />
          <Empty on={empty} />
        </MainActionPlace>
      </BarPlaceContext>
    );
    await host(page(true));
    expect(drawn!.main).toBeNull();
    await host(page(false));
    expect(drawn!.main!.label).toBe("New event");
  });

  it("folds as a list is read down, however slowly, and opens on the way back", async () => {
    await host(tab("chat"));
    const read = (from: number, to: number, step: number) =>
      act(() => {
        const by = Math.sign(to - from) * step;
        for (let y = from + by; by > 0 ? y <= to : y >= to; y += by)
          scrolled!(y, by);
      });
    read(0, 30, 5);
    expect(drawn!.folded).toBe(false);
    read(30, 100, 5);
    expect(drawn!.folded).toBe(true);
    // A wobble the other way changes nothing.
    read(100, 95, 5);
    expect(drawn!.folded).toBe(true);
    read(95, 75, 5);
    expect(drawn!.folded).toBe(false);
    read(75, 200, 5);
    expect(drawn!.folded).toBe(true);
    // Its top always has the places showing, a jump there included.
    act(() => scrolled!(0, -1));
    expect(drawn!.folded).toBe(false);
  });

  it("opens again when asked, and on another place", async () => {
    await host(tab("chat"));
    const fold = () => act(() => scrolled!(200, 200));
    fold();
    expect(drawn!.folded).toBe(true);
    act(() => drawn!.onUnfold());
    expect(drawn!.folded).toBe(false);
    fold();
    await host(tab("messages"));
    expect(drawn).toMatchObject({ place: "messages", folded: false });
  });

  it("has no say over a pushed screen's list", async () => {
    await host(<List />);
    expect(scrolled).toBeNull();
  });

  it("leaves a screen drawn outside the shell its own button", async () => {
    const onPress = vi.fn();
    await draw(<BarTeller main={main("New event", onPress)} />);
    act(() => pressable("New event").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("the bar's panel", () => {
  const onClose = vi.fn();
  const onSend = vi.fn();
  const onChange = vi.fn();
  const panel = (value: string, send = true) =>
    draw(
      <BarPanel
        label="Ask or search"
        from={BAR_TALL}
        onClose={onClose}
        field={{
          value,
          onChange,
          placeholder: "Ask or search",
          send: send
            ? { label: "Ask Frapp Intelligence", onPress: onSend }
            : null,
        }}
      >
        <Text>Go to</Text>
      </BarPanel>,
    );
  const settle = (content: number) =>
    act(() =>
      tree!.root
        .findByType("ScrollView" as never)
        .props.onContentSizeChange(374, content),
    );
  beforeEach(() => vi.clearAllMocks());

  it("grows from the bar's height to what it holds, and no taller than the screen", async () => {
    await panel("");
    expect(box("bar-panel").height).toBe(BAR_TALL);
    settle(400);
    expect(box("bar-panel").height).toBe(400 + size.barRow);
    settle(4000);
    expect(box("bar-panel").height).toBeLessThan(874);
  });

  it("opens ready to type, and closes by its X", async () => {
    await panel("");
    expect(tree!.root.findByType(TextInput).props.autoFocus).toBe(true);
    expect(pressables("Ask Frapp Intelligence")).toEqual([]);
    const x = pressables(CONTROL_WORDS.close).at(-1)!;
    expect(pressNames(x)).toEqual(["Close the bar"]);
    act(() => x.props.onPress());
    expect(onClose.mock.calls).toEqual([["x"]]);
  });

  it("closes by a tap outside, Android's back and a screen reader's escape, each saying which", async () => {
    const back = vi.mocked(BackHandler.addEventListener);
    back.mockClear();
    await panel("");
    act(() => pressables(CONTROL_WORDS.close)[0]!.props.onPress());
    const handler = back.mock.calls.at(-1)![1] as () => boolean;
    act(() => {
      // It goes no further: the page under the panel stays.
      expect(handler()).toBe(true);
    });
    act(() =>
      tree!.root
        .find(
          (node) =>
            typeof node.type === "string" && node.props.testID === "bar-panel",
        )
        .props.onAccessibilityEscape(),
    );
    expect(onClose.mock.calls).toEqual([["outside"], ["back"], ["back"]]);
  });

  it("can be emptied, back to its X, once words have made the X an arrow", async () => {
    await panel("banquet");
    expect(pressables(CONTROL_WORDS.close)).toHaveLength(1);
    act(() => pressable(CONTROL_WORDS.clear).props.onPress());
    expect(onChange.mock.calls).toEqual([[""]]);
    await panel("");
    expect(pressables(CONTROL_WORDS.clear)).toEqual([]);
    expect(pressables(CONTROL_WORDS.close)).toHaveLength(2);
  });

  it("is simply there for someone who asked for less motion", async () => {
    await panel("");
    settle(400);
    vi.mocked(withTiming).mockClear();
    box("bar-panel");
    expect(withTiming).toHaveBeenCalled();
    act(() => tree?.unmount());
    tree = undefined;
    const moves = await movesWithLessMotion(async () => {
      await panel("");
      settle(400);
      box("bar-panel");
    });
    expect(moves).toBe(0);
  });

  it("sends what is typed, from the arrow the X becomes or the keyboard", async () => {
    await panel("When is dues day?");
    act(() => pressable("Ask Frapp Intelligence").props.onPress());
    act(() => tree!.root.findByType(TextInput).props.onSubmitEditing({}));
    expect(onSend).toHaveBeenCalledTimes(2);
    // Only blanks is nothing to send.
    await panel("   ");
    expect(pressables("Ask Frapp Intelligence")).toEqual([]);
  });

  it("offers nothing to send where typing only searches", async () => {
    await panel("dues", false);
    expect(pressables("Ask Frapp Intelligence")).toEqual([]);
    expect(tree!.root.findByType(TextInput).props.returnKeyType).toBe("search");
  });
});
