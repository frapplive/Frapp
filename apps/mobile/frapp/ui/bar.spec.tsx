import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  ScrollView,
  Text,
  TextInput,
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

import { GateOpenProvider, useGateOpen } from "@repo/hooks/kept-gate";
import { MainActionPlace, useTakeMainAction } from "@repo/hooks/main-action";
import { backLabel, CONTROL_WORDS } from "@repo/validation";
import { accent, color, motion, size, space } from "@repo/theme/phone";
import { useRouter } from "expo-router";
import { Bar } from "@/frapp/ui/bar";
import { BAR_TALL } from "@/frapp/ui/bar-foot";
import {
  BarHost,
  BarPlaceContext,
  BarTeller,
  type DrawnBar,
  OPENED,
  useBarScroll,
} from "@/frapp/ui/bar-host";
import type { BarAsks } from "@/frapp/ui/bar-asks";
import type { BarMain } from "@/frapp/ui/bar-main";
import type { BarSearch } from "@/frapp/ui/bar-middle";
import { BarPanel } from "@/frapp/ui/bar-panel";
import { Layer } from "@/frapp/ui/layer";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { PHONE_WORDS } from "@/frapp/ui/words";
import { pressNames } from "@/test/press-names";
import { screenText } from "@/test/screen-text";
import { drawnSymbol } from "@/test/symbols";
import { flatStyle } from "@/test/flat-style";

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
  flatStyle(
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

/** Android's back button: the handler added last is asked first. */
const androidBack = () => {
  const held: Parameters<typeof BackHandler.addEventListener>[1][] = [];
  vi.mocked(BackHandler.addEventListener).mockImplementation((_, handler) => {
    held.push(handler);
    return { remove: () => held.splice(held.indexOf(handler), 1) } as never;
  });
  return {
    /** Whether something took the press, so the page doesn't go back. */
    press: () => {
      let taken = false;
      act(() => {
        taken = [...held]
          .reverse()
          .some((handler) => handler({} as never) === true);
      });
      return taken;
    },
  };
};

/** The phone's keyboard, brought up and put away by hand. */
const phoneKeyboard = () => {
  const heard = new Map<string, Set<(event: never) => void>>();
  vi.mocked(Keyboard.addListener).mockImplementation((name, listener) => {
    const all = heard.get(name) ?? new Set();
    heard.set(name, all.add(listener as never));
    return { remove: () => all.delete(listener as never) } as never;
  });
  const say = (name: string, height: number) =>
    act(async () =>
      heard
        .get(name)
        ?.forEach((listener) =>
          listener({ endCoordinates: { height } } as never),
        ),
    );
  return {
    up: (height: number) => say("keyboardWillShow", height),
    down: () => say("keyboardWillHide", 0),
  };
};
afterEach(() => {
  const quiet = () => ({ remove: vi.fn() }) as never;
  vi.mocked(BackHandler.addEventListener).mockImplementation(quiet);
  vi.mocked(Keyboard.addListener).mockImplementation(quiet);
});

const input = () => tree!.root.findByType(TextInput);
/** How far up the bar has moved from its place at the foot. */
const lifted = () => {
  const [{ translateY }] = box("bar").transform as [{ translateY: number }];
  return -translateY;
};

/** Draws under Reduce Motion, and says how long each change meanwhile took. */
const changesWithLessMotion = async (draws: () => Promise<void>) => {
  vi.mocked(useReducedMotion).mockReturnValue(true);
  vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
  try {
    // The setting is read as the provider mounts.
    await draws();
    vi.mocked(withTiming).mockClear();
    await draws();
    return vi
      .mocked(withTiming)
      .mock.calls.map(([, config]) => config?.duration);
  } finally {
    vi.mocked(useReducedMotion).mockReturnValue(false);
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(false);
  }
};

/** For them nothing slides or grows: what comes and goes fades, briefly. */
const onlyFades = (changes: (number | undefined)[]) => {
  expect(new Set(changes)).toEqual(new Set([motion.standard.duration]));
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

  it("gives a longer name more of the row, so it is whole on a small phone", async () => {
    await bar();
    const share = (label: string) => {
      const { style } = pressable(label).props;
      return flatStyle(
        typeof style === "function" ? style({ pressed: false }) : style,
      ).flexGrow as number;
    };
    expect(share("Calendar")).toBeGreaterThan(share("Chat"));
    expect(share("Messages")).toBe(share("Calendar"));
  });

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
    expect(flatStyle(word("Calendar").props.style).color).toBe(color.text);
    expect(flatStyle(word("Chat").props.style).color).toBe(color.textMuted);
    expect(drawnSymbol(pressable("Calendar")).color).toBe(color.text);
    expect(drawnSymbol(pressable("Chat")).color).toBe(color.textMuted);
    expect(pressable("Calendar").props.accessibilityState.selected).toBe(true);
    expect(pressable("Chat").props.accessibilityState.selected).toBe(false);
    act(() => pressable("Profile").props.onPress());
    expect(onPlace.mock.calls).toEqual([["profile"]]);
  });

  it("draws the screen's button in the chapter's colour, felt as it is pressed", async () => {
    await bar();
    expect(flatStyle(pressable("New event").props.style).backgroundColor).toBe(
      accent.primary,
    );
    act(() => pressable("New event").props.onPress());
    expect(newEvent).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
  });

  it("says why the button can't be used yet, and does nothing", async () => {
    await bar({ main: { ...MAIN, unmet: "You're offline." } });
    const button = pressable("New event");
    expect(button.props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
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
    while (flatStyle(corner.props.style)?.position !== "absolute") {
      corner = corner.parent!;
    }
    let holder = corner.parent!;
    while (!flatStyle(holder.props.style)?.width) holder = holder.parent!;
    expect(flatStyle(holder.props.style)).toMatchObject({
      width: size.iconLarge,
      height: size.iconLarge,
    });
    const { left } = flatStyle(corner.props.style) as { left: number };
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
    expect(flatStyle(word!.props.style).color).toBe(color.text);
    expect(line.props.accessibilityValue).toEqual({ text: "banquet" });
  });

  it("moves as it folds, and only fades for someone who asked for less motion", async () => {
    await bar();
    vi.mocked(withTiming).mockClear();
    await bar({ folded: true });
    expect(withTiming).toHaveBeenCalled();
    act(() => tree?.unmount());
    tree = undefined;
    let folded = true;
    const changes = await changesWithLessMotion(async () => {
      folded = !folded;
      await bar({ folded, away: folded, current: folded ? "chat" : "profile" });
    });
    onlyFades(changes);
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
      <BarTeller bar={{ main }} />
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
    drawn!.main!.onPress({} as never);
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
    await host(tab("calendar", main("New task")));
    expect(drawn!.main!.label).toBe("New task");
  });

  it("goes away as it was under a screen without one, and comes back", async () => {
    await host(tab("calendar", main("New event")));
    await host(<BarTeller bar={{}} />);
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
          <BarTeller bar={{ main: main("New event") }} />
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

  it("stays open as a list grows under it, and folded as one bounces off its end", async () => {
    await host(
      <BarPlaceContext value="chat">
        <Screen>{null}</Screen>
      </BarPlaceContext>,
    );
    const at = (y: number, content: number) =>
      act(() =>
        tree!.root.findByType(ScrollView).props.onScroll({
          nativeEvent: {
            contentOffset: { y },
            layoutMeasurement: { height: 600 },
            contentSize: { height: content },
          },
        }),
      );
    at(0, 640);
    // Rows come in over the ones showing, which stay where they are.
    at(500, 1140);
    expect(drawn!.folded).toBe(false);
    at(0, 640);
    // The end is 40 down, and the bounce goes past it and back.
    at(39, 640);
    expect(drawn!.folded).toBe(true);
    at(120, 640);
    at(41, 640);
    expect(drawn!.folded).toBe(true);
  });

  it("has no say over a pushed screen's list", async () => {
    await host(<List />);
    expect(scrolled).toBeNull();
  });

  it("leaves a screen drawn outside the shell its own button", async () => {
    const onPress = vi.fn();
    await draw(<BarTeller bar={{ main: main("New event", onPress) }} />);
    act(() => pressable("New event").props.onPress());
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("the bar on an opened page", () => {
  const onLine = vi.fn();
  const leaving = vi.fn();
  const LEAVE = {
    kind: "back",
    label: backLabel("Calendar"),
    track: "Back",
    onPress: leaving,
  } as const;
  const CANCEL = {
    kind: "cancel",
    label: CONTROL_WORDS.cancel,
    track: "Cancel",
    onPress: leaving,
  } as const;
  const save = vi.fn();
  const SAVE: BarMain = { label: "Save", onPress: save };
  const sendBack = vi.fn();
  const SEND_BACK = {
    label: "Send back",
    symbol: "undo",
    onPress: sendBack,
  } as const;
  const search = (value = "", onChange = vi.fn()): BarSearch => ({
    value,
    onChange,
    placeholder: "Search 26 members",
  });
  const page = (props: Partial<React.ComponentProps<typeof Bar>> = {}) =>
    draw(
      <Bar
        line={{ words: ["Search"], label: "Ask or search", onPress: onLine }}
        main={null}
        places={PLACES}
        current="calendar"
        onPlace={vi.fn()}
        folded={false}
        onUnfold={vi.fn()}
        leave={LEAVE}
        screen="members"
        {...props}
      />,
    );
  /** How wide the button stands, its words measured at 120. */
  const mainWidth = (label: string) => {
    const measured = tree!.root.findAll(
      (node) =>
        node.type === (Text as unknown) &&
        !!node.props.onLayout &&
        node.props.children === label,
    )[0]!;
    act(() =>
      measured.props.onLayout({ nativeEvent: { layout: { width: 120 } } }),
    );
    let node = pressable(label).parent;
    while (node && !(flatStyle(node.props.style ?? {}).overflow === "hidden"))
      node = node.parent;
    return flatStyle(node!.props.style).width;
  };
  const worded = (label: string) =>
    pressable(label)
      .findAllByType(Text)
      .some((each) => each.props.children === label);
  beforeEach(() => vi.clearAllMocks());

  it("is one row with Back to its place, the line, and no places", async () => {
    await page();
    expect(box("bar").height).toBe(size.barRow);
    expect(hidden("Chat")).toBe(true);
    expect(pressables(PHONE_WORDS.showPlaces("Calendar"))).toEqual([]);
    const back = pressable("Back to Calendar");
    expect(hidden("Back to Calendar")).toBe(false);
    expect(drawnSymbol(back).name).toBe("back");
    act(() => back.props.onPress());
    expect(leaving).toHaveBeenCalledTimes(1);
    act(() => pressable("Ask or search").props.onPress());
    expect(onLine).toHaveBeenCalledTimes(1);
  });

  it("words Cancel where the line was, with Save beside it", async () => {
    await page({ leave: CANCEL, main: SAVE });
    expect(pressables("Ask or search")).toEqual([]);
    expect(pressables("Cancel")).toHaveLength(1);
    expect(worded("Cancel")).toBe(true);
    expect(hidden("Cancel")).toBe(false);
    act(() => pressable("Cancel").props.onPress());
    expect(leaving).toHaveBeenCalledTimes(1);
    act(() => pressable("Save").props.onPress());
    expect(save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a fact", { fact: { title: "38 of 50 here" } }],
    ["a search", { search: search() }],
    ["choices", { options: [SEND_BACK] }],
  ])("makes Cancel an X beside %s", async (_, beside) => {
    await page({ leave: CANCEL, main: SAVE, ...beside });
    expect(pressables("Cancel")).toHaveLength(1);
    expect(worded("Cancel")).toBe(false);
    expect(drawnSymbol(pressable("Cancel")).name).toBe("close");
    expect(hidden("Cancel")).toBe(false);
    act(() => pressable("Cancel").props.onPress());
    expect(leaving).toHaveBeenCalledTimes(1);
  });

  it("gives its middle to the recorder, then a search, a fact, choices, Cancel and the line", async () => {
    const asked = {
      leave: CANCEL,
      holds: <Text>0:42</Text>,
      search: search(),
      fact: { title: "38 of 50 here", meta: "Closes 8 PM" },
      options: [SEND_BACK],
    };
    const drawn = () => {
      const texts = tree!.root
        .findAllByType(Text)
        .map((each) => each.props.children);
      return [
        texts.includes("0:42") && "holds",
        tree!.root.findAllByType(TextInput).length > 0 && "search",
        texts.includes("38 of 50 here") && "fact",
        pressables("Send back").length > 0 && "options",
        worded("Cancel") && "cancel",
        pressables("Ask or search").length > 0 && "line",
      ].filter(Boolean);
    };
    await page(asked);
    expect(drawn()).toEqual(["holds"]);
    await page({ ...asked, holds: null });
    expect(drawn()).toEqual(["search"]);
    await page({ ...asked, holds: null, search: null });
    // The choices are still offered beside a fact.
    expect(drawn()).toEqual(["fact", "options"]);
    await page({ leave: CANCEL, options: [SEND_BACK] });
    expect(drawn()).toEqual(["options"]);
    await page({ leave: CANCEL });
    expect(drawn()).toEqual(["cancel"]);
    await page();
    expect(pressables("Ask or search")).toHaveLength(1);
  });

  it("words a choice, and leaves only its symbol beside a fact", async () => {
    await page({ options: [SEND_BACK] });
    expect(worded("Send back")).toBe(true);
    await page({ options: [SEND_BACK], fact: { title: "Until 7:48 PM" } });
    expect(worded("Send back")).toBe(false);
    expect(drawnSymbol(pressable("Send back")).name).toBe("undo");
    act(() => pressable("Send back").props.onPress());
    expect(sendBack).toHaveBeenCalledTimes(1);
  });

  it("shrinks the button's words a little before it cuts them", async () => {
    await page({ main: { ...SAVE, label: "Take attendance" } });
    const [word] = pressable("Take attendance").findAllByType(Text);
    expect(word!.props).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
      minimumFontScale: 0.8,
    });
  });

  it("gives the button's words up before a fact's, down to its symbol", async () => {
    const attend = {
      label: "Take attendance",
      symbol: "checkIn",
      onPress: save,
    } as const;
    await page({ fact: { title: "38 of 50 here" }, main: attend });
    const lay = (width: number) =>
      act(() =>
        tree!.root
          .findAll(
            (node) =>
              typeof node.type === "string" && node.props.testID === "bar",
          )[0]!
          .props.onLayout({ nativeEvent: { layout: { width } } }),
      );
    const [needs] = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        !!node.props.onLayout &&
        node
          .findAllByType(Text)
          .some((each) => each.props.children === "38 of 50 here") &&
        node.props.testID !== "bar",
    );
    act(() =>
      needs!.props.onLayout({ nativeEvent: { layout: { width: 100 } } }),
    );
    lay(420);
    expect(mainWidth("Take attendance")).toBeGreaterThan(120);
    lay(292);
    expect(mainWidth("Take attendance")).toBe(size.barControl);
  });

  it("words Back where there is nothing to ask or find", async () => {
    await page({ line: null });
    expect(worded(LEAVE.label)).toBe(true);
    act(() => pressable(LEAVE.label).props.onPress());
    expect(leaving).toHaveBeenCalledTimes(1);
  });

  it("says why a choice can't be made yet, and does nothing", async () => {
    await page({ options: [{ ...SEND_BACK, unmet: "You're offline." }] });
    const choice = pressable("Send back");
    expect(choice.props.accessibilityState).toEqual({
      disabled: true,
      busy: false,
    });
    expect(choice.props.accessibilityHint).toBe("You're offline.");
    act(() => choice.props.onPress());
    expect(sendBack).not.toHaveBeenCalled();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      "You're offline.",
    );
    // Said over it as well, for someone who sees it.
    expect(
      tree!.root
        .findAllByType(Text)
        .some((each) => each.props.children === "You're offline."),
    ).toBe(true);
  });

  it("does nothing more while a choice or the button is on its way", async () => {
    await page({
      options: [{ ...SEND_BACK, pending: true }],
      main: { ...SAVE, pending: true },
    });
    for (const label of ["Send back", "Save"]) {
      expect(pressable(label).props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      });
      act(() => pressable(label).props.onPress());
    }
    expect(sendBack).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  describe("its search", () => {
    const type = (words: string) =>
      act(() => input().props.onChangeText(words));

    it("keeps every letter typed while the screen's answer comes back late", async () => {
      const onChange = vi.fn();
      await page({ search: search("", onChange) });
      type("b");
      type("ba");
      type("ban");
      expect(onChange.mock.calls).toEqual([["b"], ["ba"], ["ban"]]);
      for (const late of ["b", "ba"]) {
        await page({ search: search(late, onChange) });
        expect(input().props.value).toBe("ban");
      }
      type("banq");
      await page({ search: search("ban", onChange) });
      expect(input().props.value).toBe("banq");
      await page({ search: search("banq", onChange) });
      expect(input().props.value).toBe("banq");
    });

    it("shows what the screen puts in it itself", async () => {
      await page({ search: search("") });
      type("ban");
      await page({ search: search("ban") });
      await page({ search: search("") });
      expect(input().props.value).toBe("");
      await page({ search: search("banquet") });
      expect(input().props.value).toBe("banquet");
    });

    it("is emptied and left by its X, and the button is back after", async () => {
      const onChange = vi.fn();
      await page({ search: search("", onChange), main: SAVE });
      expect(pressables("Save")).toHaveLength(1);
      expect(pressables(CONTROL_WORDS.clearSearch)).toEqual([]);
      act(() => input().props.onFocus());
      expect(pressables("Save")).toEqual([]);
      type("ban");
      await page({ search: search("ban", onChange), main: SAVE });
      expect(pressables("Save")).toEqual([]);
      onChange.mockClear();
      act(() => pressable(CONTROL_WORDS.clearSearch).props.onPress());
      expect(onChange.mock.calls).toEqual([[""]]);
      expect(input().props.value).toBe("");
      expect(Keyboard.dismiss).toHaveBeenCalled();
      act(() => input().props.onBlur());
      expect(pressables("Save")).toHaveLength(1);
      expect(pressables(CONTROL_WORDS.clearSearch)).toEqual([]);
    });

    it("has the button's symbol beside the words it holds, the keyboard down", async () => {
      const copy = { ...SAVE, label: "Copy emails", symbol: "copy" } as const;
      await page({ search: search("ban"), main: copy });
      expect(pressables(CONTROL_WORDS.clearSearch)).toHaveLength(1);
      expect(mainWidth("Copy emails")).toBe(size.barControl);
      act(() => pressable("Copy emails").props.onPress());
      expect(save).toHaveBeenCalledTimes(1);
      // One with no symbol to fold to waits until they are gone.
      await page({ search: search("ban"), main: SAVE });
      expect(pressables("Save")).toEqual([]);
    });

    it("is emptied by Android's back first, which then leaves the page", async () => {
      const back = androidBack();
      const onChange = vi.fn();
      await page({ search: search("", onChange) });
      expect(back.press()).toBe(false);
      act(() => input().props.onFocus());
      type("ban");
      onChange.mockClear();
      expect(back.press()).toBe(true);
      expect(onChange.mock.calls).toEqual([[""]]);
      act(() => input().props.onBlur());
      expect(back.press()).toBe(false);
    });

    it("starts another screen's with that screen's own words", async () => {
      await page({ search: search("") });
      type("ban");
      await page({ search: search(""), screen: "photos" });
      expect(input().props.value).toBe("");
    });
  });

  it("rides on the keyboard, a step over it, and comes back down", async () => {
    const keyboard = phoneKeyboard();
    await page({ leave: CANCEL, main: SAVE });
    expect(lifted()).toBeCloseTo(0);
    await keyboard.up(300);
    expect(lifted()).toBe(300 + space[2] - size.floatingBarFoot);
    await keyboard.down();
    expect(lifted()).toBeCloseTo(0);
  });

  it("rides on a keyboard the panel left up for the form opened from it", async () => {
    const keyboard = phoneKeyboard();
    const over = (screen: string, panel: boolean) =>
      draw(
        <>
          <Bar
            line={{ words: ["Search"], label: "Search", onPress: onLine }}
            main={SAVE}
            leave={screen === "form" ? CANCEL : null}
            screen={screen}
          />
          {panel ? (
            <Layer onBack={vi.fn()}>
              <Text>The panel</Text>
            </Layer>
          ) : null}
        </>,
      );
    await over("calendar", true);
    await keyboard.up(300);
    expect(lifted()).toBeCloseTo(0);
    await over("form", false);
    expect(lifted()).toBe(300 + space[2] - size.floatingBarFoot);
  });

  it("stays where it is for the keyboard on a tab", async () => {
    const keyboard = phoneKeyboard();
    await page({ leave: null });
    await keyboard.up(300);
    expect(lifted()).toBeCloseTo(0);
  });

  it("stays where it is for a sheet's keyboard", async () => {
    const keyboard = phoneKeyboard();
    const withSheet = (open: boolean) =>
      draw(
        <>
          <Bar
            line={{ words: ["Search"], label: "Search", onPress: onLine }}
            main={null}
            places={PLACES}
            current="calendar"
            onPlace={vi.fn()}
            folded={false}
            onUnfold={vi.fn()}
            leave={LEAVE}
          />
          {open ? (
            <Layer onBack={vi.fn()}>
              <Text>A sheet</Text>
            </Layer>
          ) : null}
        </>,
      );
    await withSheet(true);
    await keyboard.up(300);
    expect(lifted()).toBeCloseTo(0);
    await keyboard.down();
    await withSheet(false);
    await keyboard.up(300);
    expect(lifted()).toBeGreaterThan(0);
  });

  it("fades one thing into the next, all there is for someone who asked for less motion", async () => {
    let opened = false;
    const changes = await changesWithLessMotion(async () => {
      opened = !opened;
      await page(
        opened ? { leave: CANCEL, main: SAVE } : { leave: null, main: null },
      );
    });
    onlyFades(changes);
    await page({ leave: CANCEL, main: SAVE });
    expect(box("bar").height).toBe(size.barRow);
    // What the bar holds fades in whatever the phone's setting.
    const [middle] = tree!.root.findAll(
      (node) => node.props.entering !== undefined,
    );
    expect(middle!.props.entering).toMatchObject({
      animation: "FadeIn",
      durationMs: motion.standard.duration,
      reduceMotionMode: "never",
    });
  });

  it("names Back, Cancel, each choice and the button for the record", async () => {
    const names = () =>
      pressNames(tree!.root).filter((name) => !name.endsWith(" tab"));
    await page({
      options: [{ ...SEND_BACK, track: "event: send back" }],
      main: { ...SAVE, label: "Approve 3", track: "event: approve" },
    });
    expect(names()).toEqual(["Back", "event: send back", "event: approve"]);
    await page({ leave: CANCEL });
    expect(names()).toEqual(["Cancel"]);
    await page({ leave: CANCEL, fact: { title: "38 of 50 here" } });
    expect(names()).toEqual(["Cancel"]);
  });
});

describe("what a page asks of the bar", () => {
  let draws = 0;
  beforeEach(() => {
    vi.clearAllMocks();
    draws = 0;
  });
  const host = (children: React.ReactNode) =>
    draw(
      <BarHost
        draw={(bar) => {
          draws += 1;
          return (
            <Bar
              {...bar}
              line={{ words: ["Search"], label: "Search", onPress: vi.fn() }}
              places={PLACES}
              current={bar.place}
              onPlace={bar.toPlace}
            />
          );
        }}
      >
        {children}
      </BarHost>,
    );
  const opened = (bar: BarAsks = {}, key = "page") => (
    <BarPlaceContext key={key} value={OPENED}>
      <BarTeller bar={bar} />
    </BarPlaceContext>
  );
  const SEARCH: BarSearch = {
    value: "",
    onChange: vi.fn(),
    placeholder: "Search messages",
  };

  it("is drawn behind the same gate as the page that asks (#8691)", async () => {
    const Open = () => <Text>{useGateOpen() ? "open" : "kept copy"}</Text>;
    const behind = (open: boolean) =>
      draw(
        <BarHost draw={() => <Open />}>
          <GateOpenProvider value={open}>{opened()}</GateOpenProvider>
        </BarHost>,
      );
    await behind(false);
    expect(screenText(tree!)).toContain("kept copy");
    await behind(true);
    expect(screenText(tree!)).not.toContain("kept copy");
  });

  it("has Back without asking, which goes back", async () => {
    await host(opened());
    act(() => pressable(CONTROL_WORDS.back).props.onPress());
    expect(vi.mocked(useRouter)().back).toHaveBeenCalledTimes(1);
  });

  it("takes a double tap as one, though another page is under the thumb by then", async () => {
    const [first, second] = [vi.fn(), vi.fn()];
    vi.useFakeTimers();
    try {
      await host([opened(), opened({ onBack: first }, "over")]);
      act(() => pressable(CONTROL_WORDS.back).props.onPress());
      await host([opened({ onBack: second })]);
      act(() => pressable(CONTROL_WORDS.back).props.onPress());
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).not.toHaveBeenCalled();
      vi.advanceTimersByTime(500);
      act(() => pressable(CONTROL_WORDS.back).props.onPress());
      expect(second).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes a double tap on the button as one", async () => {
    const save = vi.fn();
    vi.useFakeTimers();
    try {
      await host(opened({ main: { label: "Save", onPress: save } }));
      act(() => pressable("Save").props.onPress());
      act(() => pressable("Save").props.onPress());
      expect(save).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(500);
      act(() => pressable("Save").props.onPress());
      expect(save).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks a page with work on it before Back takes it away", async () => {
    const guard = vi.fn<(leave: () => void) => void>();
    await host(opened({ guard }));
    act(() => pressable(CONTROL_WORDS.back).props.onPress());
    const { back } = vi.mocked(useRouter)();
    expect(back).not.toHaveBeenCalled();
    guard.mock.calls[0]![0]();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("gives Back to a tab's own screen that asks for it", async () => {
    const onBack = vi.fn();
    const inTab = (bar: BarAsks) => (
      <BarPlaceContext value="profile">
        <BarTeller bar={bar} />
      </BarPlaceContext>
    );
    await host(inTab({}));
    expect(pressables("Back to Profile")).toEqual([]);
    expect(box("bar").height).toBe(BAR_TALL);
    await host(inTab({ onBack, backTo: "Profile" }));
    act(() => pressable("Back to Profile").props.onPress());
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(box("bar").height).toBe(size.barRow);
  });

  it("says where Back goes when the page knows", async () => {
    await host(opened({ backTo: "Calendar" }));
    expect(pressables("Back to Calendar")).toHaveLength(1);
  });

  it.each([
    ["Back", "onBack", CONTROL_WORDS.back],
    ["Cancel", "onCancel", CONTROL_WORDS.cancel],
  ] as const)("runs the page's newest %s", async (_, does, label) => {
    const before = vi.fn();
    const after = vi.fn();
    await host(opened({ [does]: before }));
    const drawn = draws;
    await host(opened({ [does]: after }));
    // Nothing new was told: only the test's own second draw.
    expect(draws).toBe(drawn + 1);
    act(() => pressable(label).props.onPress());
    expect(before).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
    expect(vi.mocked(useRouter)().back).not.toHaveBeenCalled();
  });

  it("runs the newest of its choices and its search", async () => {
    const before = vi.fn();
    const pick = vi.fn();
    const find = vi.fn();
    const more = (onPress: () => void) =>
      ({ label: "More time", symbol: "undo", onPress }) as const;
    await host(opened({ options: [more(before)] }));
    await host(opened({ options: [more(pick)] }));
    act(() => pressable("More time").props.onPress());
    await host(opened({ search: { ...SEARCH, onChange: before } }));
    await host(opened({ search: { ...SEARCH, onChange: find } }));
    act(() => input().props.onChangeText("b"));
    expect(before).not.toHaveBeenCalled();
    expect(pick).toHaveBeenCalledTimes(1);
    expect(find.mock.calls).toEqual([["b"]]);
  });

  it("draws what it holds again without the bar drawing again", async () => {
    let level: (words: string) => void = () => {};
    function Recording() {
      const [words, setWords] = useState("0:01");
      level = setWords;
      return <BarTeller bar={{ holds: <Text>{words}</Text> }} />;
    }
    const recording = (
      <BarPlaceContext value={OPENED}>
        <Recording />
      </BarPlaceContext>
    );
    await host(recording);
    const drawn = draws;
    await act(async () => level("0:02"));
    expect(
      tree!.root.findAllByType(Text).map((each) => each.props.children),
    ).toContain("0:02");
    expect(draws).toBe(drawn);
  });

  it("starts the next page's search with that page's own words", async () => {
    await host(opened({ search: SEARCH }, "members"));
    act(() => input().props.onChangeText("ban"));
    await host(opened({ search: SEARCH }, "photos"));
    expect(input().props.value).toBe("");
  });

  // A message found by a search opens its conversation, which has no bar.
  it("lets Android's back leave a screen with no bar opened from a search", async () => {
    const back = androidBack();
    await host(opened({ search: SEARCH }));
    act(() => input().props.onFocus());
    act(() => input().props.onChangeText("ban"));
    await host(null);
    expect(back.press()).toBe(false);
  });

  it("puts the keyboard away as a screen with no bar opens from a search", async () => {
    await host(opened({ search: SEARCH }));
    act(() => input().props.onFocus());
    await host(null);
    const left = tree!.root.findAllByType(TextInput).length === 0;
    expect(left || vi.mocked(Keyboard.dismiss).mock.calls.length > 0).toBe(
      true,
    );
  });

  it("is drawn in place where no bar is over the page", async () => {
    const cancel = vi.fn();
    await draw(<BarTeller bar={{ onCancel: cancel }} />);
    act(() => pressable(CONTROL_WORDS.cancel).props.onPress());
    expect(cancel).toHaveBeenCalledTimes(1);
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
  /** The phone lays out what is in it, `tall` in all, its row included. */
  const settle = (tall: number) =>
    act(() =>
      tree!.root
        .findByProps({ testID: "bar-panel-inside" })
        .props.onLayout({ nativeEvent: { layout: { height: tall } } }),
    );
  beforeEach(() => vi.clearAllMocks());

  it("grows from the bar's height to what it holds, and no taller than the screen", async () => {
    await panel("");
    expect(box("bar-panel").height).toBe(BAR_TALL);
    settle(400);
    expect(box("bar-panel").height).toBe(400);
    // No taller than the room over the bar's foot, under the clock.
    expect(box("bar-panel").maxHeight).toBeLessThan(874);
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

  it("moves nothing once it is up for someone who asked for less motion", async () => {
    await panel("");
    settle(400);
    vi.mocked(withTiming).mockClear();
    box("bar-panel");
    expect(withTiming).toHaveBeenCalled();
    act(() => tree?.unmount());
    tree = undefined;
    const changes = await changesWithLessMotion(async () => {
      await panel("");
      settle(400);
      box("bar-panel");
    });
    // It is as tall as what is in it at once: nothing grows.
    expect(new Set(changes)).toEqual(new Set([0]));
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
