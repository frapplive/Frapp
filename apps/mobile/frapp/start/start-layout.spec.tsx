import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../ui/ask-host", () => ({ AskHost: () => null }));
const app = vi.hoisted(() => ({ onIn: null as (() => void) | null }));
vi.mock("./app-ahead", () => ({
  AppAhead: ({ onIn }: { onIn: () => void }) => {
    app.onIn = onIn;
    return null;
  },
}));
vi.mock("../house/house", () => ({
  HouseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
const light = vi.hoisted(() => ({ heard: [] as string[] }));
vi.mock("../house/door-light", () => ({
  doorLight: {
    ready: () => light.heard.push("ready"),
    on: () => light.heard.push("on"),
    notNeeded: () => light.heard.push("not needed"),
  },
}));
// The open route: it says what it hears of the frame.
const route = vi.hoisted(() => ({
  path: "/sign-in",
  mounts: 0,
  throws: false,
  /** A page like a council's check-in is open, not a step of signing in. */
  page: null as React.ReactNode,
  back: vi.fn(),
  away: { words: false, through: null as (() => void) | null },
}));
vi.mock("expo-router", async () => {
  const { createElement, useEffect } = await import("react");
  function OpenScreen() {
    route.away = useAway();
    if (route.throws) throw new Error("This screen broke.");
    return route.page;
  }
  return {
    usePathname: () => route.path,
    useSegments: () => ["(auth)", "sign-in"],
    useGlobalSearchParams: () => ({}),
    useRouter: () => ({ back: route.back }),
    Redirect: "Redirect",
    // As expo-router's does: the navigator, and the open screen in the layout
    // it was given.
    Slot: ({
      screenLayout,
    }: {
      screenLayout: (screen: object) => React.ReactNode;
    }) => {
      useEffect(() => {
        route.mounts += 1;
      }, []);
      return screenLayout({
        route: { name: "sign-in" },
        navigation: { addListener: () => () => undefined },
        children: createElement(OpenScreen),
      });
    },
  };
});

import { useFonts } from "expo-font";
import { setRecorder } from "@repo/observability/identified-posthog";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import {
  CONTROL_WORDS,
  ERROR_CARD_WORDS,
  FRAPP_ERROR_WORDS,
} from "@repo/validation";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { timing } from "@repo/theme/phone";
import { Bar } from "../ui/bar";
import { Screen } from "../ui/screen";
import { dismissToast, errorToast } from "../ui/toast";
import { useAway } from "./away";
import { StartLayout } from "./start-layout";

/** The frame of the screens before the app; who stands in it is `auth-layout.spec.tsx`'s. */
describe("the frame of the screens before the app", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (props: Parameters<typeof StartLayout>[0] = {}) =>
    act(async () => {
      if (tree) tree.update(<StartLayout {...props} />);
      else tree = create(<StartLayout {...props} />);
    });
  const covers = () => tree!.root.findAllByProps({ testID: "start-cover" });
  const hidden = () =>
    tree!.root.findAllByProps({ accessibilityElementsHidden: true });
  const redirects = () =>
    tree!.root
      .findAll((node) => (node.type as unknown) === "Redirect")
      .map(({ props }) => props.href);

  beforeEach(() => {
    vi.useFakeTimers();
    route.mounts = 0;
    route.throws = false;
    route.page = null;
    app.onIn = null;
    light.heard = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    // The frame a screen's content is told on, which the next one needs run.
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  // With nothing drawn, the router reads the address as the first file's:
  // every cold start went by way of `/chapters`.
  it("draws its routes from the first render, before anything has loaded", async () => {
    vi.mocked(useFonts).mockReturnValue([false, null]);
    await draw();
    expect(route.mounts).toBe(1);
    vi.mocked(useFonts).mockReturnValue([true, null]);
    await draw();
    expect(route.mounts).toBe(1);
  });

  it("keeps the open route under a screen that breaks, with a way to try again", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => undefined);
    route.throws = true;
    await draw();
    expect(screenText(tree!)).toContain(FRAPP_ERROR_WORDS.broke);
    expect(route.mounts).toBe(1);
    route.throws = false;
    await pressByLabel(() => tree!).press(ERROR_CARD_WORDS.retry);
    expect(screenText(tree!)).not.toContain(FRAPP_ERROR_WORDS.broke);
    expect(route.mounts).toBe(1);
    said.mockRestore();
  });

  it("gives a page opened from outside the app Back in the bar, and a step of signing in none", async () => {
    await draw();
    const bars = () => tree!.root.findAllByType(Bar);
    expect(bars()).toEqual([]);
    act(() => tree!.unmount());
    tree = undefined;
    route.page = <Screen>{null}</Screen>;
    await draw();
    expect(bars()).toHaveLength(1);
    await pressByLabel(() => tree!).press(CONTROL_WORDS.back);
    expect(route.back).toHaveBeenCalledTimes(1);
  });

  it("covers the open screen and hides it from a screen reader, keeping it mounted", async () => {
    await draw();
    expect(covers()).toHaveLength(0);
    expect(hidden()).toHaveLength(0);
    expect(route.away).toEqual({ words: false, through: null });

    await draw({ screen: "covered" });
    expect(covers().length).toBeGreaterThan(0);
    expect(hidden().length).toBeGreaterThan(0);
    expect(route.mounts).toBe(1);
  });

  it("tells a start that meets sign-in as sign-in, once its cover has gone", async () => {
    const { rows } = recordRows();
    // An address nobody was at yet: the tests before this one were at sign-in.
    route.path = "/sign-in/";
    await draw({ screen: "covered" });
    await act(async () => void (await vi.advanceTimersByTimeAsync(2_000)));
    await draw();
    await act(async () => void (await vi.advanceTimersByTimeAsync(100)));
    const [row, ...more] = await rows();
    setRecorder(null);
    expect(row).toMatchObject({
      kind: "screen",
      name: "sign-in",
      outcome: "ok",
      facts: { start: "cold" },
    });
    expect(row!.ms).toBeGreaterThanOrEqual(2_000);
    expect(more).toEqual([]);
  });

  it("puts the words away over the same house, while it finds out where they go", async () => {
    await draw();
    await draw({ screen: "away" });
    expect(covers()).toHaveLength(0);
    expect(route.away).toEqual({ words: true, through: null });
    expect(route.mounts).toBe(1);
  });

  it("sends an account elsewhere without taking the frame down", async () => {
    await draw({ screen: "away" });
    await draw({ screen: "away", to: "/welcome" });
    expect(redirects()).toEqual(["/welcome"]);
    expect(route.mounts).toBe(1);
  });

  it("goes into the app once you are through its door and it has something to show", async () => {
    await draw({ screen: "away", to: "/chat", opens: true });
    expect(redirects()).toEqual([]);
    expect(route.away.words).toBe(true);
    act(() => route.away.through!());
    expect(redirects()).toEqual([]);
    act(() => app.onIn!());
    expect(redirects()).toEqual(["/chat"]);
  });

  it("has the door's light over the app from when they are sent in, and not before", async () => {
    await draw({ screen: "away" });
    expect(light.heard).toEqual([]);
    await draw({ screen: "away", to: "/chat", opens: true });
    act(() => route.away.through!());
    expect(light.heard).toEqual(["ready"]);
    act(() => app.onIn!());
    expect(light.heard).toEqual(["ready", "on"]);
  });

  it("puts no light over an account that goes elsewhere", async () => {
    await draw({ screen: "away", to: "/welcome" });
    expect(redirects()).toEqual(["/welcome"]);
    expect(light.heard).toEqual([]);
  });

  // The app's launch is timed from here. Started any sooner, a slow phone spent
  // it at the door and opened on the channel list.
  it("says they are going only as they go", async () => {
    const onGoes = vi.fn();
    await draw({ screen: "away", to: "/chat", opens: true, onGoes });
    act(() => route.away.through!());
    act(() => void vi.advanceTimersByTime(timing.houseStays - 1));
    expect(onGoes).not.toHaveBeenCalled();
    act(() => app.onIn!());
    expect(redirects()).toEqual(["/chat"]);
    expect(onGoes).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(1));
    expect(onGoes).toHaveBeenCalledTimes(1);
  });

  it("goes in anyway when the door is too long about it", async () => {
    await draw({ screen: "away", to: "/chat", opens: true });
    act(() => app.onIn!());
    act(() => void vi.advanceTimersByTime(timing.doorOpens - 1));
    expect(redirects()).toEqual([]);
    act(() => void vi.advanceTimersByTime(1));
    expect(redirects()).toEqual(["/chat"]);
  });

  it("goes in anyway when the app is too long about it, which says so itself", async () => {
    await draw({ screen: "away", to: "/chat", opens: true });
    act(() => route.away.through!());
    act(() => void vi.advanceTimersByTime(timing.houseStays - 1));
    expect(redirects()).toEqual([]);
    act(() => void vi.advanceTimersByTime(1));
    expect(redirects()).toEqual(["/chat"]);
  });

  it("reads nothing of the app until someone is on the way in", async () => {
    await draw();
    await draw({ screen: "away" });
    expect(app.onIn).toBeNull();
  });

  // These screens sit outside the shell, which has its own.
  it("shows a toast (#8544)", async () => {
    await draw();
    let id = 0;
    await act(async () => {
      id = errorToast({ line: "That code didn't work.", track: "spec" });
    });
    expect(screenText(tree!)).toContain("That code didn't work.");
    await act(async () => void dismissToast(id));
  });
});
