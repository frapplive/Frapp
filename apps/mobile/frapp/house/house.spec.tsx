import { Platform } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FRAPP_HOUSE,
  type HouseCommand,
  type HouseEvent,
  type HouseView,
} from "@repo/house-scene/view";

vi.mock("@/lib/house/house-page", async (actual) => ({
  ...(await actual<object>()),
  housePage: () => "<canvas>",
}));

const launch = vi.hoisted(() => ({ holds: new Set<object>() }));
vi.mock("@/lib/launch/launch-gate", () => ({
  launchGate: {
    hold: () => {
      const hold = {};
      launch.holds.add(hold);
      return () => void launch.holds.delete(hold);
    },
  },
}));

const report = vi.hoisted(() => ({
  reportHouseFailure: vi.fn(),
  reportHousePace: vi.fn(),
}));
vi.mock("./house-report", () => report);
vi.mock("./house-still", async (actual) => ({
  ...(await actual<object>()),
  houseStill: () => 1,
}));

import * as router from "expo-router";
import { flatStyle } from "@/test/flat-style";
import { setWebViewLoaderForTests, type WebViewProps } from "@/lib/webview";
import { WORDS_WAIT_MS } from "@repo/hooks/house-behind";
import { timing } from "../theme";
import { HouseProvider, useHouse } from "./house";

const { __blur, __refocus } = router as unknown as Record<
  "__blur" | "__refocus",
  () => void
>;

const FREE = { top: 90, right: 0, bottom: 260, left: 0 };
const ROOM: HouseView = { ...FRAPP_HOUSE, place: "room" };
const LIT: HouseView = { ...FRAPP_HOUSE, digits: 3 };

let page: WebViewProps | null = null;
let told: HouseCommand[] = [];
function FakeWebView({ ref, ...props }: WebViewProps) {
  page = props;
  const handle = {
    injectJavaScript: (script: string) =>
      new Function("window", script)({
        house: (...commands: HouseCommand[]) => told.push(...commands),
      }),
  };
  if (ref && typeof ref === "object") ref.current = handle;
  return null;
}

const words = { arrived: false, drawn: false, hurry: () => {} };
type Shown = { view?: HouseView | null; free?: typeof FREE; held?: boolean };
function Screen({ view = FRAPP_HOUSE, free = FREE, held }: Shown) {
  Object.assign(words, useHouse(view, free, held));
  return null;
}

const last = (type: HouseCommand["type"]) =>
  told.filter((command) => command.type === type).at(-1);
const say = (...events: HouseEvent[]) =>
  act(() =>
    events.forEach((event) =>
      page!.onMessage!({ nativeEvent: { data: JSON.stringify(event) } }),
    ),
  );
const standing = ({ place, room, letters }: HouseView): HouseEvent => ({
  type: "settled",
  place,
  room,
  letters,
});

describe("the house behind the screens before the app", () => {
  let tree: ReactTestRenderer;
  let door: "opening" | "open" | null = null;
  const draw = (view?: HouseView | null, more?: Omit<Shown, "view">) =>
    act(() => {
      const screens = (
        <HouseProvider door={door}>
          <Screen view={view} {...more} />
        </HouseProvider>
      );
      if (tree) tree.update(screens);
      else tree = create(screens);
    });
  const still = () => tree.root.findAllByProps({ testID: "house-still" });
  const light = () => tree.root.findAllByProps({ testID: "house-light" });
  /** Up and drawing, at the street. */
  const up = () => {
    draw();
    say({ type: "ready" }, standing(FRAPP_HOUSE), { type: "drawn" });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    tree = undefined as unknown as ReactTestRenderer;
    page = null;
    told = [];
    door = null;
    setWebViewLoaderForTests(() => ({ WebView: FakeWebView }));
  });
  afterEach(() => {
    act(() => tree?.unmount());
    expect(launch.holds.size).toBe(0);
    setWebViewLoaderForTests(null);
    vi.useRealTimers();
  });

  it("shows a still picture, with the words on it, until the drawing is up", () => {
    draw();
    expect(still().length).toBeGreaterThan(0);
    expect(words.arrived).toBe(true);

    say({ type: "ready" });
    expect(last("view")).toEqual({ type: "view", view: FRAPP_HOUSE });
    expect(last("frame")).toEqual({ type: "frame", frame: FREE });
    say(standing(FRAPP_HOUSE), { type: "drawn" });
    expect(still()).toHaveLength(0);
    expect(words.arrived).toBe(true);
  });

  it("never leaves an invite's words on the bare dark: its own house is drawn over the picture", () => {
    const theirs = { ...FRAPP_HOUSE, letters: "KTG" };
    draw(theirs);
    expect(still().length).toBeGreaterThan(0);
    say({ type: "ready" }, standing(theirs), { type: "drawn" });
    expect(still()).toHaveLength(0);
  });

  it("isn't an invite's house until theirs is up in place of Frapp's, however long that takes", () => {
    up();
    expect(words.drawn).toBe(true);
    const theirs = { ...FRAPP_HOUSE, letters: "KTG" };
    draw(theirs);
    act(() => void vi.advanceTimersByTime(WORDS_WAIT_MS));
    expect(words.drawn).toBe(false);
    say(standing(theirs));
    expect(words.drawn).toBe(true);
    // Its door and its room are that house too.
    draw({ ...theirs, place: "porch" });
    expect(words.drawn).toBe(true);
    draw({ ...theirs, place: "room" });
    expect(words.drawn).toBe(true);
  });

  it("moves once for a step that is waiting for its keyboard", () => {
    up();
    const above = { ...FREE, bottom: 520 };
    told = [];
    draw(LIT, { free: { ...FREE, bottom: 300 }, held: true });
    expect(told).toEqual([]);
    draw(LIT, { free: above });
    expect(last("view")).toEqual({ type: "view", view: LIT });
    expect(told.filter(({ type }) => type === "frame")).toEqual([
      { type: "frame", frame: above },
    ]);
  });

  it("doesn't keep someone out of the room for a keyboard", () => {
    up();
    draw(ROOM, { held: true });
    expect(last("view")).toEqual({ type: "view", view: ROOM });
  });

  it("is placed at once on a step that opens with its keyboard", () => {
    draw(FRAPP_HOUSE, { held: true });
    expect(still().length).toBeGreaterThan(0);
    say({ type: "ready" });
    expect(last("frame")).toEqual({ type: "frame", frame: FREE });
  });

  it("keeps the picture that is up while a screen doesn't know which house it is", () => {
    draw();
    draw(null);
    expect(still().length).toBeGreaterThan(0);
  });

  it("shows nothing for a screen that doesn't know yet, when none was up", () => {
    draw(null);
    expect(still()).toHaveLength(0);
  });

  it("holds the launch logo for the drawing, but not for long", () => {
    draw();
    expect(launch.holds.size).toBe(1);
    act(() => void vi.advanceTimersByTime(timing.houseLaunchWait));
    expect(launch.holds.size).toBe(0);
  });

  it("keeps the words away during the walk in, and lets a tap end it", () => {
    up();
    draw(ROOM);
    expect(words.arrived).toBe(false);
    act(() => words.hurry());
    expect(told.at(-1)).toEqual({ type: "finish" });
    say(standing(ROOM));
    expect(words.arrived).toBe(true);
  });

  it("never keeps the words away for long, whatever the drawing does", () => {
    up();
    draw(ROOM);
    act(() => void vi.advanceTimersByTime(WORDS_WAIT_MS));
    expect(words.arrived).toBe(true);
  });

  it("opens a new page when the phone closes one, where the last one was", () => {
    up();
    draw(ROOM);
    told = [];
    act(() => page!.onContentProcessDidTerminate!());
    expect(words.arrived).toBe(true);
    expect(still().length).toBeGreaterThan(0);
    say({ type: "ready" });
    expect(last("view")).toEqual({ type: "view", view: ROOM });
    say(standing(ROOM), { type: "drawn" });
    expect(still()).toHaveLength(0);
    expect(report.reportHouseFailure).toHaveBeenCalledWith("terminated");
  });

  it("stays a still picture once the page has been lost three times", () => {
    draw();
    for (let i = 0; i < 3; i++) act(() => page!.onRenderProcessGone!());
    expect(tree.root.findAllByType(FakeWebView)).toHaveLength(0);
    expect(still().length).toBeGreaterThan(0);
    draw(ROOM);
    expect(words.arrived).toBe(true);
  });

  it("is a still picture on a build with no WebView, with nothing kept waiting", () => {
    setWebViewLoaderForTests(() => null);
    draw();
    expect(still().length).toBeGreaterThan(0);
    expect(launch.holds.size).toBe(0);
    draw(ROOM);
    expect(words.arrived).toBe(true);
  });

  // Android closes the page as these screens are taken down: signing back in
  // went from the open door to a black screen, and then to the app.
  it("has the light inside the door lie over the page by the time the app is next, on Android", () => {
    const os = vi.spyOn(Platform, "OS", "get").mockReturnValue("android");
    const THROUGH: HouseView = { ...FRAPP_HOUSE, place: "through" };
    up();
    expect(light()).toHaveLength(0);
    door = "opening";
    draw(THROUGH);
    expect(flatStyle(light()[0]!.props.style).opacity).toBe(0);
    door = "open";
    draw(THROUGH);
    expect(flatStyle(light()[0]!.props.style).opacity).toBeUndefined();
    os.mockRestore();
  });

  it("leaves the light to the drawing on an iPhone, which keeps the page", () => {
    up();
    door = "open";
    draw({ ...FRAPP_HOUSE, place: "through" });
    expect(light()).toHaveLength(0);
  });

  it("rests while another kind of screen is in front, and takes nothing from the one behind", () => {
    up();
    expect(last("pause")).toEqual({ type: "pause", paused: false });
    act(() => __blur());
    expect(last("pause")).toEqual({ type: "pause", paused: true });
    told = [];
    draw(ROOM);
    expect(last("view")).toBeUndefined();
    act(() => __refocus());
    expect(last("view")).toEqual({ type: "view", view: ROOM });
    expect(last("pause")).toEqual({ type: "pause", paused: false });
  });

  it("says how it ran on this phone", () => {
    up();
    const pace: HouseEvent = {
      type: "pace",
      place: "street",
      frames: 120,
      slow: 2,
      worst: 61,
      density: 2.5,
    };
    say(pace);
    expect(report.reportHousePace).toHaveBeenCalledWith(pace);
  });
});
