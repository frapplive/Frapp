/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * #3346: which keyboard-avoiding view a screen gets, per platform and path.
 *
 * On the first Play build the keyboard covered the chat composer. The app-wide
 * `KeyboardProvider` stops Android's window from resizing for the keyboard,
 * and the thread had switched React Native's avoiding view off on Android
 * because it assumed the window would resize. These pin the three cases, so a
 * later edit can't send Android store builds back to an avoiding view that
 * does nothing.
 */

const env = vi.hoisted(() => ({ executionEnvironment: "bare" }));

/**
 * The bottom inset the screen's SafeAreaView pads, the keyboard's height as
 * the library's context last had it, and the frame-by-frame handlers the
 * views registered (`useKeyboardHandler`), which a test calls as the
 * library would.
 */
type KeyboardEvent = { height: number; progress: number };
type Handlers = Partial<
  Record<
    "onStart" | "onMove" | "onInteractive" | "onEnd",
    (event: KeyboardEvent) => void
  >
>;
const device = vi.hoisted(() => ({
  bottomInset: 0,
  keyboardHeight: 0,
  handlers: [] as Handlers[],
  /** What listens to the library's own events, by event. */
  heard: new Map<string, ((event: { height: number }) => void)[]>(),
}));

/** The library reports the keyboard's top, as it would on one frame. */
function keyboardAt(
  height: number,
  kind: "onStart" | "onMove" | "onInteractive" | "onEnd" = "onMove",
) {
  for (const handler of device.handlers) {
    handler[kind]?.({ height, progress: height > 0 ? 1 : 0 });
  }
}

vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({
    top: 0,
    right: 0,
    left: 0,
    bottom: device.bottomInset,
  }),
}));

vi.mock("expo-constants", () => ({
  default: {
    get executionEnvironment() {
      return env.executionEnvironment;
    },
  },
  ExecutionEnvironment: {
    Bare: "bare",
    Standalone: "standalone",
    StoreClient: "storeClient",
  },
}));

type KeyboardControllerModule =
  typeof import("react-native-keyboard-controller");

/** The library's view, as a host the renderer can find by name. */
const FAKE_MODULE = {
  KeyboardProvider: "KeyboardProvider",
  KeyboardAvoidingView: "LibraryKeyboardAvoidingView",
  // The library's shared value runs from 0 to minus the keyboard's height.
  useReanimatedKeyboardAnimation: () => ({
    height: { get: () => -device.keyboardHeight },
  }),
  useKeyboardHandler: (handler: Handlers) => {
    device.handlers.push(handler);
  },
  KeyboardEvents: {
    addListener: (name: string, listener: (e: { height: number }) => void) => {
      device.heard.set(name, [...(device.heard.get(name) ?? []), listener]);
      return {
        remove: () =>
          device.heard.set(
            name,
            (device.heard.get(name) ?? []).filter((one) => one !== listener),
          ),
      };
    },
  },
} as unknown as KeyboardControllerModule;

let originalOS: string;

/** The timeline's drag, as `useKeyboardDrag` hands it to a list. */
let drag: { onScrollBeginDrag: () => void; onScrollEndDrag: () => void };
function Drag({
  use,
}: {
  use: () => {
    onScrollBeginDrag: () => void;
    onScrollEndDrag: () => void;
  };
}) {
  drag = use();
  return null;
}

/** The seat of the area a panel is in, as `usePanelSeat` hands it over. */
type Height = { get: () => number; set: (to: number) => void };
let seat: { shown: Height; rest: Height };
function Seat({ use }: { use: () => { shown: Height; rest: Height } }) {
  seat = use();
  return null;
}

beforeEach(async () => {
  vi.resetModules();
  const { Platform } = await import("react-native");
  originalOS = Platform.OS;
});

afterEach(async () => {
  vi.restoreAllMocks();
  const { Platform } = await import("react-native");
  (Platform as { OS: string }).OS = originalOS;
});

async function renderArea(
  os: string,
  path: "native" | "expo-go",
  iosInsetFromScrollView = false,
  atScreenBottom = false,
) {
  const { Platform } = await import("react-native");
  (Platform as { OS: string }).OS = os;
  env.executionEnvironment = path === "expo-go" ? "storeClient" : "bare";

  const keyboard = await import("./keyboard");
  const loader = vi.fn(() => FAKE_MODULE);
  keyboard.setKeyboardControllerLoaderForTests(loader);

  let tree!: ReactTestRenderer;
  act(() => {
    const area = (
      <keyboard.KeyboardAvoidingArea
        style={{ flex: 1 }}
        collapsable={false}
        iosInsetFromScrollView={iosInsetFromScrollView}
        atScreenBottom={atScreenBottom}
      >
        <React.Fragment />
      </keyboard.KeyboardAvoidingArea>
    );
    // A conversation sits inside the app's keyboard provider; the plain
    // cases are checked for whether they load the library at all.
    tree = create(
      atScreenBottom ? (
        <keyboard.KeyboardProviderGuarded>
          <Drag use={keyboard.useKeyboardDrag} />
          {area}
        </keyboard.KeyboardProviderGuarded>
      ) : (
        area
      ),
    );
  });
  return { tree, loader };
}

function only(tree: ReactTestRenderer, name: string) {
  return tree.root.findAll((node) => (node.type as unknown) === name);
}

describe("KeyboardAvoidingArea (#3346)", () => {
  it("uses the library's view with padding on an Android store build", async () => {
    const { tree } = await renderArea("android", "native");

    const [view] = only(tree, "LibraryKeyboardAvoidingView");
    expect(view).toBeDefined();
    expect(view.props.behavior).toBe("padding");
    expect(view.props.automaticOffset).toBe(true);
    // The screen's own props reach the view it renders.
    expect(view.props.collapsable).toBe(false);
    expect(view.props.style).toEqual({ flex: 1 });
    expect(only(tree, "KeyboardAvoidingView")).toHaveLength(0);
  });

  it("keeps React Native's padding view on iOS, without loading the library", async () => {
    const { tree, loader } = await renderArea("ios", "native");

    const [view] = only(tree, "KeyboardAvoidingView");
    expect(view.props.behavior).toBe("padding");
    expect(only(tree, "LibraryKeyboardAvoidingView")).toHaveLength(0);
    expect(loader).not.toHaveBeenCalled();
  });

  it("falls back to React Native's view, with no behaviour, on Android in Expo Go", async () => {
    const { tree, loader } = await renderArea("android", "expo-go");

    const [view] = only(tree, "KeyboardAvoidingView");
    expect(view.props.behavior).toBeUndefined();
    expect(only(tree, "LibraryKeyboardAvoidingView")).toHaveLength(0);
    expect(loader).not.toHaveBeenCalled();
  });

  // Sign-in's scroll view takes the keyboard inset itself on iOS
  // (`automaticallyAdjustKeyboardInsets`); padding around it would count the
  // keyboard twice. That prop does nothing on Android.
  it("is a plain view on iOS when the scroll view takes the inset itself", async () => {
    const { tree, loader } = await renderArea("ios", "native", true);

    expect(only(tree, "KeyboardAvoidingView")).toHaveLength(0);
    expect(only(tree, "LibraryKeyboardAvoidingView")).toHaveLength(0);
    const [view] = only(tree, "View");
    expect(view.props.style).toEqual({ flex: 1 });
    expect(loader).not.toHaveBeenCalled();
  });

  it("still pads on an Android store build when the scroll view takes the iOS inset", async () => {
    const { tree } = await renderArea("android", "native", true);

    const [view] = only(tree, "LibraryKeyboardAvoidingView");
    expect(view.props.behavior).toBe("padding");
    expect(view.props.iosInsetFromScrollView).toBeUndefined();
  });
});

/**
 * #4010: on production Android the chat composer stopped short of the keyboard
 * by about a system bar (Gboard, gesture navigation). The library's view works
 * its lift out from the window's height and the view's measured position as
 * well as the keyboard's height; a screen-bottom area uses the keyboard's
 * height less the bottom inset alone.
 */
describe("KeyboardAvoidingArea atScreenBottom (#4010, #8028)", () => {
  afterEach(() => {
    device.bottomInset = 0;
    device.keyboardHeight = 0;
    device.handlers = [];
    device.heard.clear();
  });

  function paddingBottom(view: ReturnType<typeof only>[number]) {
    const [, lift] = view.props.style as [unknown, { paddingBottom: number }];
    return lift.paddingBottom;
  }

  it("pads by the keyboard's height less the bottom inset on an Android store build", async () => {
    // Edge to edge with gesture navigation: the keyboard's height counts the
    // navigation bar, and so does the inset the SafeAreaView pads. The
    // keyboard is already up as the screen mounts.
    device.bottomInset = 24;
    device.keyboardHeight = 336;
    const { tree } = await renderArea("android", "native", false, true);

    expect(only(tree, "LibraryKeyboardAvoidingView")).toHaveLength(0);
    const [view] = only(tree, "Animated.View");
    expect(paddingBottom(view)).toBe(312);
    // The screen's own props and style reach the view it renders.
    expect(view.props.collapsable).toBe(false);
    expect((view.props.style as unknown[])[0]).toEqual({ flex: 1 });
  });

  it("follows the keyboard frame by frame, and as it resizes (emoji panel, another keyboard)", async () => {
    device.bottomInset = 24;
    const { tree } = await renderArea("android", "native", false, true);
    const [view] = only(tree, "Animated.View");
    expect(paddingBottom(view)).toBe(0);

    keyboardAt(200);
    expect(paddingBottom(view)).toBe(176);
    keyboardAt(336, "onEnd");
    expect(paddingBottom(view)).toBe(312);
    keyboardAt(420);
    expect(paddingBottom(view)).toBe(396);
    keyboardAt(0, "onEnd");
    expect(paddingBottom(view)).toBe(0);
  });

  /**
   * #8028: React Native's view moves only on the keyboard's events, and a
   * drag that pulls the keyboard down sends none until the finger lifts, so
   * the composer floated where the keyboard had been.
   */
  it("follows a drag that pulls the keyboard down on an iPhone, before any event", async () => {
    device.bottomInset = 34;
    device.keyboardHeight = 336;
    const { tree, loader } = await renderArea("ios", "native", false, true);

    expect(loader).toHaveBeenCalled();
    expect(only(tree, "KeyboardAvoidingView")).toHaveLength(0);
    const [view] = only(tree, "Animated.View");
    // Up: the keyboard less the home bar's inset, as React Native's view
    // gave a screen in a bottom-padded SafeAreaView.
    expect(paddingBottom(view)).toBe(302);

    act(() => drag.onScrollBeginDrag());
    keyboardAt(200, "onInteractive");
    expect(paddingBottom(view)).toBe(166);
    keyboardAt(20, "onInteractive");
    expect(paddingBottom(view)).toBe(0);
  });

  it("leaves Expo Go on React Native's view", async () => {
    const ios = await renderArea("ios", "expo-go", false, true);
    expect(only(ios.tree, "KeyboardAvoidingView")[0].props.behavior).toBe(
      "padding",
    );
    // Only the content's own view, which leaves a panel its room.
    expect(
      only(ios.tree, "Animated.View").map((view) => view.props.testID),
    ).toEqual(["keyboard-area-content"]);

    const go = await renderArea("android", "expo-go", false, true);
    expect(
      only(go.tree, "KeyboardAvoidingView")[0].props.behavior,
    ).toBeUndefined();
  });

  /** A panel handed to its screen from inside the area, as the composer's library is. */
  async function renderWithPanel(
    os: "ios" | "android",
    path: "native" | "expo-go",
  ) {
    const { Platform } = await import("react-native");
    (Platform as { OS: string }).OS = os;
    env.executionEnvironment = path === "expo-go" ? "storeClient" : "bare";
    const keyboard = await import("./keyboard");
    const panels = await import("./keyboard-panel");
    keyboard.setKeyboardControllerLoaderForTests(() => FAKE_MODULE);
    const Panel = ({ covers }: { covers: boolean }) => (
      <>
        <Seat use={panels.usePanelSeat} />
        <panels.KeyboardPanel covers={covers}>
          <React.Fragment key="card" />
        </panels.KeyboardPanel>
      </>
    );
    const drawn = (covers: boolean) => (
      <keyboard.KeyboardProviderGuarded>
        <panels.KeyboardPanelPlace>
          <keyboard.KeyboardAvoidingArea style={{ flex: 1 }} atScreenBottom>
            <Panel covers={covers} />
            <keyboard.ScreenBottomEdge gap={8} testID="edge">
              <React.Fragment />
            </keyboard.ScreenBottomEdge>
          </keyboard.KeyboardAvoidingArea>
        </panels.KeyboardPanelPlace>
      </keyboard.KeyboardProviderGuarded>
    );
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(drawn(false));
    });
    const named = (testID: string) => () =>
      tree.root.find(
        (node) => typeof node.type === "string" && node.props.testID === testID,
      );
    return {
      tree,
      seat,
      screen: named("keyboard-panel-content"),
      panel: named("keyboard-panel"),
      content: named("keyboard-area-content"),
      edge: named("edge"),
      cover: (covers: boolean) => act(() => tree.update(drawn(covers))),
    };
  }

  it("rises by the larger of the keyboard and its panel on a store build (#9544)", async () => {
    device.bottomInset = 34;
    const { tree, seat, edge } = await renderWithPanel("ios", "native");
    const [area] = only(tree, "Animated.View");
    seat.rest.set(336);
    seat.shown.set(336);
    // The panel alone, keyboard-high: as the keyboard would hold them.
    expect(paddingBottom(area)).toBe(302);
    expect(paddingBottom(edge())).toBe(42);
    // The keyboard comes up behind it at the same height: nothing moves.
    keyboardAt(336, "onEnd");
    expect(paddingBottom(area)).toBe(302);
    // A taller keyboard rules; a panel pulled past its rest lifts no further.
    keyboardAt(400, "onEnd");
    expect(paddingBottom(area)).toBe(366);
    keyboardAt(0, "onEnd");
    seat.shown.set(800);
    expect(paddingBottom(area)).toBe(302);
    seat.shown.set(100);
    expect(paddingBottom(area)).toBe(66);
  });

  it("gives the panel its room on the fallback path too", async () => {
    device.bottomInset = 34;
    const { seat, content, edge } = await renderWithPanel("ios", "expo-go");
    expect(paddingBottom(content())).toBe(0);
    expect(paddingBottom(edge())).toBe(34);
    seat.rest.set(300);
    seat.shown.set(300);
    expect(paddingBottom(content())).toBe(266);
    expect(paddingBottom(edge())).toBe(42);
  });

  it("draws the panel over its whole screen, which a screen reader leaves while the panel covers it", async () => {
    const { screen, panel, cover } = await renderWithPanel("ios", "native");
    expect(panel().props.pointerEvents).toBe("box-none");
    expect(screen().props.accessibilityElementsHidden).toBe(false);
    cover(true);
    expect(screen().props.accessibilityElementsHidden).toBe(true);
    expect(screen().props.importantForAccessibility).toBe(
      "no-hide-descendants",
    );
  });

  it("keeps how tall the keyboard last stood, for a panel that opens in its place", async () => {
    await renderWithPanel("ios", "native");
    const { keyboardLastStood } = await import("./keyboard-panel");
    expect(keyboardLastStood()).toBe(0);
    for (const listener of device.heard.get("keyboardDidShow") ?? []) {
      listener({ height: 336 });
    }
    expect(keyboardLastStood()).toBe(336);
  });
});

/**
 * The composer's foot (#7626, #8028): its pad and the area's lift together
 * put it `gap` over the keyboard or clear of the home bar, with no step
 * between the two, a drag included.
 */
describe("ScreenBottomEdge", () => {
  afterEach(() => {
    device.bottomInset = 0;
    device.keyboardHeight = 0;
    device.handlers = [];
    device.heard.clear();
  });

  async function renderEdge(
    os: string,
    path: "native" | "expo-go",
    rests?: number,
  ) {
    const { Platform } = await import("react-native");
    (Platform as { OS: string }).OS = os;
    env.executionEnvironment = path === "expo-go" ? "storeClient" : "bare";
    const keyboard = await import("./keyboard");
    keyboard.setKeyboardControllerLoaderForTests(() => FAKE_MODULE);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <keyboard.KeyboardProviderGuarded>
          <Drag use={keyboard.useKeyboardDrag} />
          <keyboard.ScreenBottomEdge
            gap={8}
            rests={rests}
            style={{ paddingTop: 4 }}
          >
            <React.Fragment />
          </keyboard.ScreenBottomEdge>
        </keyboard.KeyboardProviderGuarded>,
      );
    });
    return { tree };
  }

  const paddingBottomOf = (node: ReturnType<typeof only>[number]) =>
    (node.props.style as [unknown, { paddingBottom: number }])[1].paddingBottom;
  const padOf = (node: ReturnType<typeof only>[number]) =>
    (node.props.style as [unknown, { paddingBottom: number }])[1].paddingBottom;

  it("rides the keyboard down a drag on a store build, to rest on the home bar", async () => {
    device.bottomInset = 34;
    device.keyboardHeight = 336;
    const { tree } = await renderEdge("ios", "native");
    const [edge] = only(tree, "Animated.View");
    // Up: the inset the area's lift leaves out, plus the gap.
    expect(padOf(edge)).toBe(42);

    act(() => drag.onScrollBeginDrag());
    keyboardAt(20, "onInteractive");
    expect(padOf(edge)).toBe(34);
    keyboardAt(30, "onInteractive");
    expect(padOf(edge)).toBe(38);
    keyboardAt(0, "onEnd");
    expect(padOf(edge)).toBe(34);
  });

  // The bar stands where it does on every page while the keyboard is down,
  // and closer to it once it is up (#9140).
  it("rests as far from the edge as it is told, and still sits a gap over the keyboard", async () => {
    device.keyboardHeight = 260;
    const { tree } = await renderEdge("ios", "native", 22);
    const [edge] = only(tree, "Animated.View");
    expect(padOf(edge)).toBe(8);
    act(() => drag.onScrollBeginDrag());
    // On its way down it stops at its rest: 12 over a keyboard 10 tall.
    keyboardAt(10, "onInteractive");
    expect(padOf(edge)).toBe(12);
    keyboardAt(0, "onEnd");
    expect(padOf(edge)).toBe(22);
  });

  /** UIKit's own events, as React Native passes them on. */
  async function uikit() {
    const { Keyboard } = await import("react-native");
    const heard: Record<string, (event: unknown) => void> = {};
    vi.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
      heard[name] = listener as (event: unknown) => void;
      return { remove: () => {} } as ReturnType<typeof Keyboard.addListener>;
    });
    return {
      didShow: (height: number) =>
        act(() => heard.keyboardDidShow!({ endCoordinates: { height } })),
      didHide: () => act(() => heard.keyboardDidHide!({})),
    };
  }

  /** The iPhone's foot with the keyboard up, 336 tall: its pad reads 42. */
  async function footOnKeyboard() {
    device.bottomInset = 34;
    device.keyboardHeight = 336;
    const { tree } = await renderEdge("ios", "native");
    const [edge] = only(tree, "Animated.View");
    // Up again, start to end, as any open keyboard got there.
    keyboardAt(336, "onStart");
    keyboardAt(336, "onEnd");
    expect(padOf(edge)).toBe(42);
    return { tree, pad: () => padOf(edge) };
  }

  /**
   * #8533 (Paul's iPhone, 2026-12-21): the box sat behind an open keyboard
   * after a photo send. On iOS 26 the library can read its hidden view, hung
   * on another screen, as a keyboard under the screen; with no drag that is
   * not followed.
   */
  it("follows the keyboard's interactive moves only while the messages are dragged", async () => {
    const { pad } = await footOnKeyboard();
    keyboardAt(-540, "onInteractive");
    expect(pad()).toBe(42);

    act(() => drag.onScrollBeginDrag());
    keyboardAt(20, "onInteractive");
    expect(pad()).toBe(34);
  });

  describe("once a drag is let go", () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

    it("goes with the keyboard until it rests, back up with no word that it did", async () => {
      const { pad } = await footOnKeyboard();
      act(() => drag.onScrollBeginDrag());
      keyboardAt(20, "onInteractive");
      act(() => drag.onScrollEndDrag());
      keyboardAt(30, "onInteractive");
      expect(pad()).toBe(38);
      wait(500);
      expect(pad()).toBe(42);
      // The drag is over: a stray move is nobody's again.
      keyboardAt(20, "onInteractive");
      expect(pad()).toBe(42);
    });

    it("leaves a keyboard on its way down to finish, and stays down after", async () => {
      const { pad } = await footOnKeyboard();
      act(() => drag.onScrollBeginDrag());
      act(() => drag.onScrollEndDrag());
      keyboardAt(0, "onStart");
      keyboardAt(30);
      wait(500);
      expect(pad()).toBe(38);
      keyboardAt(0, "onEnd");
      // UIKit hasn't said it is down yet; the box doesn't go back up.
      act(() => drag.onScrollBeginDrag());
      act(() => drag.onScrollEndDrag());
      wait(500);
      expect(pad()).toBe(34);
    });

    it("doesn't take the box from a second drag", async () => {
      const { pad } = await footOnKeyboard();
      act(() => drag.onScrollBeginDrag());
      act(() => drag.onScrollEndDrag());
      wait(300);
      act(() => drag.onScrollBeginDrag());
      keyboardAt(20, "onInteractive");
      wait(500);
      expect(pad()).toBe(34);
      keyboardAt(30, "onInteractive");
      expect(pad()).toBe(38);
    });
  });

  it("follows no stray move once the messages closed in the middle of a drag", async () => {
    const keyboard = await import("./keyboard");
    keyboard.setKeyboardControllerLoaderForTests(() => FAKE_MODULE);
    env.executionEnvironment = "bare";
    const { Platform } = await import("react-native");
    (Platform as { OS: string }).OS = "ios";
    device.bottomInset = 34;
    device.keyboardHeight = 336;
    const app = (messages: boolean) => (
      <keyboard.KeyboardProviderGuarded>
        {messages ? <Drag use={keyboard.useKeyboardDrag} /> : null}
        <keyboard.ScreenBottomEdge key="foot" gap={8}>
          <React.Fragment />
        </keyboard.ScreenBottomEdge>
      </keyboard.KeyboardProviderGuarded>
    );
    let tree!: ReactTestRenderer;
    act(() => void (tree = create(app(true))));
    act(() => drag.onScrollBeginDrag());
    act(() => tree.update(app(false)));
    keyboardAt(20, "onInteractive");
    expect(padOf(only(tree, "Animated.View")[0])).toBe(42);
  });

  it("takes UIKit's word for where the keyboard rests, though the move there never ended", async () => {
    const said = await uikit();
    const { pad } = await footOnKeyboard();
    keyboardAt(0, "onEnd");
    expect(pad()).toBe(34);
    // The library heard nothing of the keyboard coming back.
    said.didShow(336);
    expect(pad()).toBe(42);
    // It heard the start of its going, and no more.
    keyboardAt(0, "onStart");
    said.didHide();
    expect(pad()).toBe(34);
    // Neither left it thinking the keyboard still moves.
    said.didShow(336);
    expect(pad()).toBe(42);
  });

  it("passes over UIKit's late word about the move before the one under way", async () => {
    const said = await uikit();
    const { pad } = await footOnKeyboard();
    keyboardAt(0, "onEnd");
    keyboardAt(336, "onStart");
    keyboardAt(200);
    said.didHide();
    expect(pad()).toBe(42);
  });

  it("gives the lift and the foot one keyboard, so they can't disagree", async () => {
    const { Platform } = await import("react-native");
    (Platform as { OS: string }).OS = "ios";
    env.executionEnvironment = "bare";
    device.bottomInset = 34;
    const keyboard = await import("./keyboard");
    keyboard.setKeyboardControllerLoaderForTests(() => FAKE_MODULE);
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <keyboard.KeyboardProviderGuarded>
          <keyboard.KeyboardAvoidingArea atScreenBottom>
            <keyboard.ScreenBottomEdge gap={8}>
              <React.Fragment />
            </keyboard.ScreenBottomEdge>
          </keyboard.KeyboardAvoidingArea>
        </keyboard.KeyboardProviderGuarded>,
      );
    });
    // One handler for the app, not one per view.
    expect(device.handlers).toHaveLength(1);
    keyboardAt(336, "onEnd");
    const [area, edge] = only(tree, "Animated.View");
    expect(paddingBottomOf(area)).toBe(302);
    expect(padOf(edge)).toBe(42);
  });

  it("keeps the event-driven pad on the fallback path", async () => {
    device.bottomInset = 34;
    const { tree } = await renderEdge("ios", "expo-go");
    const [edge] = only(tree, "Animated.View");
    expect(padOf(edge)).toBe(34);
  });
});

describe("keyboardLift (#4010)", () => {
  it.each([
    // [keyboard height, bottom inset, lift]
    [336, 24, 312], // edge to edge, gesture navigation
    [336, 48, 288], // edge to edge, three-button navigation
    [312, 0, 312], // bars not translucent: neither counts the navigation bar
    [0, 24, 0], // closed
    [10, 24, 0], // mid-close, below the inset: never negative
  ])("keyboard %i over inset %i lifts %i", (keyboard, inset, lift) => {
    return import("./keyboard").then(({ keyboardLift }) => {
      expect(keyboardLift(keyboard, inset)).toBe(lift);
    });
  });
});
