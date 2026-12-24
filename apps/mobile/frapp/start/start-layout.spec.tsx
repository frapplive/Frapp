import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("../fonts", () => ({
  FrappFonts: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("../ui/ask-host", () => ({ AskHost: () => null }));
vi.mock("../house/house", () => ({
  HouseProvider: ({ children }: { children: React.ReactNode }) => children,
}));
// The open route: it says what it hears of the frame.
const route = vi.hoisted(() => ({
  mounts: 0,
  away: { words: false, through: null as (() => void) | null },
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    usePathname: () => "/sign-in",
    useGlobalSearchParams: () => ({}),
    useRouter: () => ({}),
    Redirect: "Redirect",
    Slot: () => {
      route.away = useAway();
      useEffect(() => {
        route.mounts += 1;
      }, []);
      return null;
    },
  };
});

import { screenText } from "@/test/screen-text";
import { timing } from "../theme";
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
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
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

  it("goes into the app once you are through its door", async () => {
    await draw({ screen: "away", to: "/chat", opens: true });
    expect(redirects()).toEqual([]);
    expect(route.away.words).toBe(true);
    act(() => route.away.through!());
    expect(redirects()).toEqual(["/chat"]);
  });

  it("goes in anyway when the door is too long about it", async () => {
    await draw({ screen: "away", to: "/chat", opens: true });
    act(() => void vi.advanceTimersByTime(timing.doorOpens - 1));
    expect(redirects()).toEqual([]);
    act(() => void vi.advanceTimersByTime(1));
    expect(redirects()).toEqual(["/chat"]);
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
