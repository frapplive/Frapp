import { useLayoutEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessibilityInfo,
  BackHandler,
  Keyboard,
  Text,
  TextInput,
} from "react-native";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
const house = vi.hoisted(() => ({
  view: null as unknown,
  /** It is told to stay as it is, for the keyboard that is coming. */
  held: false,
  free: null as { bottom: number } | null,
  /** Every place it was told to leave free. */
  told: [] as number[],
  arrived: true,
  /** The drawing is up. */
  drawn: true,
  hurry: vi.fn(),
}));
vi.mock("../house/house", () => ({
  useHouse: (view: unknown, free: { bottom: number } | null, held: boolean) => {
    Object.assign(house, { view, free, held });
    if (free && house.told.at(-1) !== free.bottom) house.told.push(free.bottom);
    const { arrived, drawn, hurry } = house;
    return { arrived, drawn, hurry };
  },
}));
/** The keyboard: where it comes to rest, and how far up it is. */
const keys = vi.hoisted(() => {
  const value = () => {
    let now = 0;
    return { get: () => now, set: (next: number) => void (now = next) };
  };
  return { rest: 0, height: value(), open: value() };
});
vi.mock("@/lib/keyboard", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/keyboard")>()),
  useKeyboardRoom: () => ({
    up: keys.rest > 0,
    rest: keys.rest,
    height: keys.height,
    open: keys.open,
  }),
}));

import { NavigationContext } from "expo-router/react-navigation";
import { withDelay, withTiming } from "react-native-reanimated";
import { BARE_ROOM } from "@repo/hooks/start-house";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import { START_WORDS } from "@repo/validation";
import { fakeScreen } from "@/test/fake-screen";
import { flatStyle } from "@/test/flat-style";
import { nextFieldTakesKeyboard } from "@/test/next-field";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { size, space, timing } from "@repo/theme/phone";
import { useContentReady } from "../ui/content-ready";
import { FrappUi } from "../ui/provider";
import { AwayProvider, type Away } from "./away";
import { Aside, FieldRelay, Stage } from "./stage";

const STAYS: Away = { words: false, through: null };
const KEYBOARD = 300;

describe("one step over the house", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);

  type Step = Partial<Parameters<typeof Stage>[0]> & { away?: Away };
  const draw = ({ away = STAYS, ...step }: Step = {}) =>
    act(() => {
      const drawn = (
        <FrappUi>
          <AwayProvider value={away}>
            <Stage
              step="one"
              label="What's your email?"
              view={FRAPP_HOUSE}
              {...step}
            >
              {step.children ?? <Text>Words</Text>}
            </Stage>
          </AwayProvider>
        </FrappUi>
      );
      if (tree) tree.update(drawn);
      else tree = create(drawn);
    });
  const natives = () =>
    tree!.root.findAll((node) => typeof node.type === "string");
  /** The panel the words are in, the last thing that says how tall it is. */
  const panel = () =>
    tree!.root.findAll(
      (node) =>
        (node.type as unknown) === "Animated.View" && !!node.props.onLayout,
    )[0]!;
  const tall = (height: number, part = panel()) =>
    act(() =>
      part.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
      }),
    );
  /** The keyboard on its way, which it says once and then takes its time. */
  const keyboard = (rest: number) => {
    keys.rest = rest;
    draw();
    keys.height.set(rest);
    keys.open.set(rest > 0 ? 1 : 0);
  };
  const said = vi.mocked(AccessibilityInfo.announceForAccessibility);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    Object.assign(house, {
      view: null,
      free: null,
      told: [],
      arrived: true,
      drawn: true,
    });
    keys.rest = 0;
    keys.height.set(0);
    keys.open.set(0);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.mocked(Keyboard.dismiss).mockReset();
    vi.useRealTimers();
  });

  describe("the panel and the keyboard", () => {
    it("leaves the house what the words don't take, once they are measured", () => {
      draw();
      expect(house.free).toBeNull();
      tall(200);
      expect(house.free).toMatchObject({ top: 0, bottom: 200 + space[4] });
    });

    it("tells the house how far the buttons in the corners come", () => {
      draw();
      tall(200);
      expect(house.free).toMatchObject({ corners: space[3] + size.touch });
    });

    it("rises by what the keyboard needs, which the house hears as it starts and not on the way", () => {
      draw();
      tall(200);
      house.told = [];
      keyboard(KEYBOARD);
      // It is told as the keyboard starts; the panel's own measures on the
      // way are the same words moving.
      tall(180);
      tall(160);
      act(() => void vi.advanceTimersByTime(timing.keyboardRests));
      expect(house.told[0]).toBe(200 + KEYBOARD + space[3.5]);
      expect(house.told).toHaveLength(2);
      expect(house.told[1]).toBe(160 + KEYBOARD + space[3.5]);

      const lifted = natives().map(
        (node) => flatStyle(node.props.style).paddingBottom,
      );
      expect(lifted).toContain(KEYBOARD + space[3.5]);
    });

    describe("on a phone that takes its time", () => {
      const children = (
        <>
          <Aside>
            <Text>By continuing</Text>
          </Aside>
          <TextInput />
        </>
      );
      /** What the words take without what steps aside, over the keyboard. */
      const WORKED_OUT = 200 - 40 - space[3.5] + KEYBOARD + space[3.5];
      const rests = () =>
        act(() => void vi.advanceTimersByTime(timing.keyboardRests));

      it("holds what it worked out until the words have moved, and only then measures them", () => {
        draw({ children });
        const aside = tree!.root
          .findAllByType(Aside)[0]!
          .findAll((node) => typeof node.type === "string")
          .find((node) => node.props.onLayout)!;
        tall(40, aside);
        tall(200);
        house.told = [];
        keys.rest = KEYBOARD;
        draw({ children });
        // Nothing has moved yet, so what was measured is how tall it was.
        rests();
        rests();
        expect(house.told).toEqual([WORKED_OUT]);
        // Each step of the way is no place to rest either.
        for (const height of [190, 175, 160]) {
          tall(height);
          act(() => void vi.advanceTimersByTime(timing.keyboardRests - 1));
        }
        expect(house.told).toEqual([WORKED_OUT]);
        tall(150);
        rests();
        expect(house.told).toEqual([WORKED_OUT, 150 + KEYBOARD + space[3.5]]);
      });

      it("isn't moved by being laid out again as if nothing had stepped aside", () => {
        draw({ children });
        const aside = tree!.root
          .findAllByType(Aside)[0]!
          .findAll((node) => typeof node.type === "string")
          .find((node) => node.props.onLayout)!;
        tall(40, aside);
        tall(200);
        house.told = [];
        keys.rest = KEYBOARD;
        draw({ children });
        tall(200 - 40 - space[3.5]);
        rests();
        // From one field to the next, with the keyboard where it is.
        tall(200);
        tall(200 - 40 - space[3.5]);
        rests();
        expect(house.told).toEqual([WORKED_OUT]);
        // A line more under a field is a move all the same.
        tall(170);
        expect(house.told).toEqual([WORKED_OUT, 170 + KEYBOARD + space[3.5]]);
      });
    });

    describe("a step that opens the keyboard itself", () => {
      it("has the house wait for it, and move once", () => {
        draw({ typed: true });
        tall(200);
        expect(house.held).toBe(true);
        keys.rest = KEYBOARD;
        draw({ typed: true });
        expect(house.held).toBe(false);
        // Put away by hand: there is none on its way.
        keys.rest = 0;
        draw({ typed: true });
        expect(house.held).toBe(false);
        // The next one's is, unless it is up already.
        draw({ typed: true, step: "two" });
        expect(house.held).toBe(true);
        keys.rest = KEYBOARD;
        draw({ typed: true, step: "two" });
        draw({ typed: true, step: "three" });
        expect(house.held).toBe(false);
      });

      it("doesn't wait long on a phone that never opens one", () => {
        draw({ typed: true });
        act(() => void vi.advanceTimersByTime(timing.keyboardComes - 1));
        expect(house.held).toBe(true);
        act(() => void vi.advanceTimersByTime(1));
        expect(house.held).toBe(false);
      });

      it("isn't waited for once you are on the way in", () => {
        draw({ typed: true, away: { words: true, through: null } });
        expect(house.held).toBe(false);
      });
    });

    describe("the dark the words bring with them", () => {
      const dark = () =>
        flatStyle(
          natives().find((node) => node.props.testID === "start-shade")!.props
            .style,
        ).opacity;
      /** All of it at once, and then not until what moved has been still. */
      const comes = vi.mocked(withDelay);

      it("comes as the keyboard moves them, before the house has made room", () => {
        draw();
        tall(200);
        comes.mockClear();
        keyboard(KEYBOARD);
        draw();
        expect(withTiming).toHaveBeenCalledWith(1, { duration: 0 });
        expect(comes).toHaveBeenCalledOnce();
        expect(comes).toHaveBeenCalledWith(timing.startShadeHolds, 0);
        expect(dark()).toBe(0);
      });

      it("comes with a taller step, and not with a shorter one", () => {
        draw();
        tall(200);
        comes.mockClear();
        tall(150);
        expect(comes).not.toHaveBeenCalled();
        tall(240);
        expect(comes).toHaveBeenCalledOnce();
      });

      it("comes with the first step of a screen, over the house the last one left", () => {
        draw();
        expect(comes).not.toHaveBeenCalled();
        tall(200);
        expect(comes).toHaveBeenCalledOnce();
      });

      it("is there for as long as there is no drawing", () => {
        house.drawn = false;
        draw();
        expect(dark()).toBe(1);
        house.drawn = true;
        draw();
        expect(comes).toHaveBeenCalledOnce();
        expect(dark()).toBe(0);
      });
    });

    it("puts away what isn't needed to type, and tells the house without it", () => {
      const children = (
        <>
          <Aside>
            <Text>By continuing</Text>
          </Aside>
          <TextInput />
        </>
      );
      draw({ children });
      const aside = () =>
        tree!.root
          .findAllByType(Aside)[0]!
          .findAll((node) => typeof node.type === "string");
      act(() =>
        aside()
          .find((node) => node.props.onLayout)!
          .props.onLayout({ nativeEvent: { layout: { height: 40 } } }),
      );
      tall(200);
      house.told = [];
      keys.rest = KEYBOARD;
      draw({ children });
      expect(house.told).toEqual([
        200 - 40 - space[3.5] + KEYBOARD + space[3.5],
      ]);
      keys.open.set(1);
      draw({ children });
      const [stepped] = aside();
      expect(flatStyle(stepped!.props.style)).toMatchObject({
        height: 0,
        opacity: 0,
        // Or what is in it is measured at no height, and stays gone.
        overflow: "scroll",
      });
      expect(stepped!.props).toMatchObject({
        pointerEvents: "none",
        accessibilityElementsHidden: true,
      });

      keys.rest = 0;
      keys.open.set(0);
      draw({ children });
      expect(flatStyle(aside()[0]!.props.style)).toMatchObject({
        height: 40,
        opacity: 1,
      });
    });

    it("looks closely at what is being typed only while it is", () => {
      const view = { ...BARE_ROOM, look: "you" } as const;
      draw({ view });
      expect(house.view).toMatchObject({ look: null });
      keys.rest = KEYBOARD;
      draw({ view });
      expect(house.view).toMatchObject({ look: "you" });
    });
  });

  describe("walking", () => {
    const words = () =>
      panel().props as {
        pointerEvents: string;
        accessibilityElementsHidden: boolean;
      };

    it("keeps the words back until you are in the room, and a tap gets you there", () => {
      house.arrived = false;
      draw({ view: BARE_ROOM });
      expect(words()).toMatchObject({
        pointerEvents: "none",
        accessibilityElementsHidden: true,
      });
      const behind = tree!.root.findAll(
        (node) => node.props.accessible === false && node.props.onPress,
      )[0]!;
      act(() => behind.props.onPress());
      expect(house.hurry).toHaveBeenCalledTimes(1);

      house.arrived = true;
      draw({ view: BARE_ROOM });
      expect(words().pointerEvents).toBe("box-none");
    });

    it("has them up at once between the street and the door", () => {
      house.arrived = false;
      draw({ view: { ...FRAPP_HOUSE, place: "porch" } });
      expect(words().pointerEvents).toBe("box-none");
    });

    it("puts the keyboard away with a tap beside the words", () => {
      keys.rest = KEYBOARD;
      draw();
      const behind = tree!.root.findAll(
        (node) => node.props.accessible === false && node.props.onPress,
      )[0]!;
      act(() => behind.props.onPress());
      expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
      expect(house.hurry).not.toHaveBeenCalled();
    });

    it("goes through the door when the frame says so, and says once it is", () => {
      const through = vi.fn();
      house.arrived = false;
      draw({ away: { words: true, through } });
      expect(house.view).toMatchObject({ place: "through" });
      expect(words().pointerEvents).toBe("none");
      expect(Keyboard.dismiss).toHaveBeenCalled();
      expect(through).not.toHaveBeenCalled();
      house.arrived = true;
      draw({ away: { words: true, through } });
      expect(through).toHaveBeenCalled();
    });
  });

  /** Its row says how long somebody looked at a house with nothing said yet. */
  describe("as a screen", () => {
    function At({ screen }: { screen: string }) {
      useContentReady(screen, screen);
      return null;
    }
    const page = (screen: string, words: string | null, more: Step = {}) =>
      act(() => {
        const drawn = (
          <FrappUi>
            <AwayProvider value={more.away ?? STAYS}>
              <At screen={screen} />
              <Stage step={words ?? "reading"} label="Step" view={BARE_ROOM}>
                {words ? <Text>{words}</Text> : null}
              </Stage>
            </AwayProvider>
          </FrappUi>
        );
        if (tree) tree.update(drawn);
        else tree = create(drawn);
      });
    const passes = (ms: number) =>
      act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
    const gone: Away = { words: true, through: null };
    afterEach(() => setRecorder(null));

    it("is there once its words are up: read, walked to and not put away", async () => {
      const { rows } = recordRows();
      house.arrived = false;
      page("join", null);
      await passes(1_000);
      page("join", "Name");
      await passes(1_000);
      house.arrived = true;
      page("join", "Name");
      await passes(1_000);
      // Another step of it, and its words put away as they go in.
      page("join", "Photo");
      page("join", "Photo", { away: gone });
      await passes(1_000);
      const [row, ...more] = await rows();
      expect(row).toMatchObject({
        kind: "screen",
        name: "join",
        outcome: "ok",
      });
      expect(row!.ms).toBeGreaterThanOrEqual(2_000);
      expect(row!.ms).toBeLessThan(2_100);
      expect(more).toEqual([]);
    });

    it("is none that never had words: whoever has nothing left to say is sent on from the welcome", async () => {
      const { rows } = recordRows();
      page("sign-in", "Ways in");
      await passes(500);
      page("sign-in", "Ways in", { away: gone });
      page("welcome", null);
      await passes(500);
      page("chat/channel", "Words");
      await passes(100);
      expect(await rows()).toMatchObject([
        { name: "sign-in", outcome: "ok", facts: { start: "cold" } },
        { name: "chat/channel", screen: "sign-in", outcome: "ok" },
      ]);
    });
  });

  describe("taps", () => {
    /** The step hears a tap when no view above it keeps the tap. */
    const takes = () =>
      !tree!.root
        .findAll((node) => !!node.props.onStartShouldSetResponderCapture)
        .some((node) => node.props.onStartShouldSetResponderCapture());

    it("lets go of the second half of a double tap, and of nothing after it", () => {
      draw();
      act(() => void vi.advanceTimersByTime(timing.stepTakesTaps));
      expect(takes()).toBe(true);
      draw({ step: "two" });
      expect(takes()).toBe(false);
      act(() => void vi.advanceTimersByTime(timing.stepTakesTaps));
      expect(takes()).toBe(true);
    });
  });

  describe("the way back", () => {
    it("is a button, and Android's own Back", async () => {
      const back = vi.fn();
      draw({ back });
      await press(START_WORDS.back);
      const [event, heard] = vi.mocked(BackHandler.addEventListener).mock
        .calls[0]!;
      expect(event).toBe("hardwareBackPress");
      expect(heard({} as never)).toBe(true);
      expect(back).toHaveBeenCalledTimes(2);
    });

    it("is the screen's in front, while this one is under it", () => {
      const back = vi.fn();
      const screen = fakeScreen();
      act(() => {
        tree = create(
          <FrappUi>
            <NavigationContext.Provider value={screen.navigation as never}>
              <Stage step="one" label="One" view={FRAPP_HOUSE} back={back}>
                <Text>Words</Text>
              </Stage>
            </NavigationContext.Provider>
          </FrappUi>,
        );
      });
      const [, heard] = vi.mocked(BackHandler.addEventListener).mock.lastCall!;
      act(() => screen.blur());
      expect(heard({} as never)).toBe(false);
      expect(back).not.toHaveBeenCalled();
      act(() => screen.focus());
      expect(heard({} as never)).toBe(true);
      expect(back).toHaveBeenCalledOnce();
    });

    it("isn't there where there is none, and Android's Back is the phone's", () => {
      draw();
      expect(find(START_WORDS.back)).toHaveLength(0);
      expect(BackHandler.addEventListener).not.toHaveBeenCalled();
    });
  });

  it("tells a screen reader what each step is as it comes up, and not the walk to it", async () => {
    vi.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(true);
    house.arrived = false;
    draw({ view: BARE_ROOM });
    await act(async () => undefined);
    expect(said).not.toHaveBeenCalled();
    house.arrived = true;
    draw({ view: BARE_ROOM });
    expect(said).toHaveBeenLastCalledWith("What's your email?");
    draw({ view: BARE_ROOM, label: "Check your email" });
    expect(said).toHaveBeenLastCalledWith("Check your email");
    expect(said).toHaveBeenCalledTimes(2);
    vi.mocked(AccessibilityInfo.isScreenReaderEnabled).mockResolvedValue(false);
  });

  it("shows what stands over the panel only with the words", () => {
    const above = <Text>Results</Text>;
    draw({ above });
    expect(screenText(tree!)).toContain("Results");
    draw({ above, away: { words: true, through: null } });
    expect(screenText(tree!)).not.toContain("Results");
  });

  it("keeps the last field until the next has taken the keyboard from it", () => {
    const relay = (at: string) =>
      draw({
        typed: true,
        children: (
          <FieldRelay at={at}>
            {(step) => <TextInput accessibilityLabel={step} />}
          </FieldRelay>
        ),
      });
    const fields = () =>
      natives()
        .filter((node) => (node.type as unknown) === "TextInput")
        .map((node) => node.props.accessibilityLabel);
    relay("email");
    relay("code");
    expect(fields()).toEqual(["email", "code"]);
    // On iOS a field under `pointerEvents="none"` lets go of the keyboard at
    // once: it went down between the email and its code on every iPhone.
    const leaving = natives().find(
      (node) => node.props.accessibilityLabel === "email",
    )!;
    for (let over = leaving.parent; over; over = over.parent)
      expect(over.props.pointerEvents).not.toBe("none");
    // However long that takes: on a phone that stalled, the last one went by
    // the clock, and the keyboard with it.
    act(() => void vi.advanceTimersByTime(60_000));
    expect(fields()).toEqual(["email", "code"]);
    nextFieldTakesKeyboard(tree!);
    expect(fields()).toEqual(["code"]);
    expect(Keyboard.dismiss).not.toHaveBeenCalled();
  });

  /** Whether the field was still there each time the keyboard was put away. */
  const letGo = (here: { field: boolean }) => {
    const there: boolean[] = [];
    vi.mocked(Keyboard.dismiss).mockImplementation(
      () => void there.push(here.field),
    );
    return there;
  };
  /** A field that says when it goes, as React Native's own tidies up. */
  function Typed({ here }: { here: { field: boolean } }) {
    useLayoutEffect(() => {
      here.field = true;
      return () => void (here.field = false);
    }, [here]);
    return <TextInput />;
  }

  it("lets go of the keyboard before its field goes with it", () => {
    const here = { field: false };
    draw({ children: <Typed here={here} /> });
    const there = letGo(here);
    act(() => tree!.unmount());
    expect(there).toEqual([true]);
    expect(here.field).toBe(false);
  });

  it("puts the keyboard away for a step with nothing to type in, from the field", () => {
    const here = { field: false };
    const relay = (at: "email" | "ways") =>
      draw({
        typed: at === "email",
        children: (
          <FieldRelay at={at}>
            {(step) => (step === "email" ? <Typed here={here} /> : null)}
          </FieldRelay>
        ),
      });
    relay("email");
    const there = letGo(here);
    relay("ways");
    expect(there).toEqual([true]);
    act(() => void vi.advanceTimersByTime(timing.fieldRelay));
    expect(here.field).toBe(false);
    // Android keeps a view that can collapse out of the way, and moves the
    // field into it as it leaves, which takes the keyboard's field from it.
    const kept = tree!.root.findAll((node) => node.props.collapsable === false);
    expect(kept.length).toBeGreaterThan(0);
  });
});
