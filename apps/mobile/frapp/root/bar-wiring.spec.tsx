import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { FRAPP_ERROR_WORDS } from "@repo/validation";
import { Bar } from "@repo/ui/phone/bar";
import { BarHost } from "@repo/ui/phone/bar-host";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";
import { frappStackScreenLayout, frappTabScreenLayout } from "./frapp-error";

const PLACES = [
  { key: "chat", label: "Chat", symbol: "chat" },
  { key: "calendar", label: "Calendar", symbol: "calendar" },
] as const;

/**
 * The bar over the app's own screens, put together as the app does: the
 * layouts hand a screen its place, the screen what it asks of the bar and its
 * scrolling, and the bar goes to another tab by the navigator in front
 * (#9140).
 */
describe("the bar over the app's screens", () => {
  let tree: ReactTestRenderer | undefined;
  const navigate = vi.fn();
  /** One screen's navigation: in front, or under the page opened over it. */
  const fakeNavigation = () => {
    const heard = new Set<() => void>();
    let front = true;
    return {
      navigate,
      isFocused: () => front,
      addListener: (_: string, listener: () => void) => {
        heard.add(listener);
        return () => void heard.delete(listener);
      },
      setFront: (next: boolean) => {
        if (front === next) return;
        front = next;
        heard.forEach((listener) => listener());
      },
    };
  };
  let navigations = new Map<string, ReturnType<typeof fakeNavigation>>();
  const { find, press } = pressByLabel(() => tree!);
  const newEvent = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.clearAllMocks();
    navigations = new Map();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  type Drawn = {
    layout: typeof frappStackScreenLayout;
    name: string;
    screen: React.ReactNode;
  };
  /** Draws the stack as it stands, the last one in front. */
  const draw = async (...stack: Drawn[]) => {
    const ui = (
      <FrappUi>
        <BarHost
          draw={(bar) => (
            <Bar
              {...bar}
              line={{ words: ["Search"], label: "Search", onPress: vi.fn() }}
              places={PLACES}
              current={bar.place}
              onPlace={bar.toPlace}
            />
          )}
        >
          {stack.map(({ layout, name, screen }) => {
            const navigation = navigations.get(name) ?? fakeNavigation();
            navigations.set(name, navigation);
            return (
              <NavigationContext key={name} value={navigation as never}>
                {layout({
                  route: { name },
                  navigation: {
                    isFocused: () => true,
                    addListener: () => () => {},
                  },
                  children: screen,
                })}
              </NavigationContext>
            );
          })}
        </BarHost>
      </FrappUi>
    );
    await act(async () => {
      stack.forEach(({ name }, at) =>
        navigations.get(name)?.setFront(at === stack.length - 1),
      );
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
  };
  const chat: Drawn = {
    layout: frappTabScreenLayout,
    name: "chat",
    screen: (
      <Screen
        bar={{
          main: {
            label: "New event",
            symbol: "addToCalendar",
            onPress: newEvent,
          },
        }}
      >
        {null}
      </Screen>
    ),
  };
  const page = (screen: React.ReactNode): Drawn => ({
    layout: frappStackScreenLayout,
    name: "channel",
    screen,
  });
  const opened = (bar?: BarAsks) => page(<Screen bar={bar}>{null}</Screen>);
  const bar = () => tree!.root.findAllByType(Bar)[0]?.props;
  const scroll = (y: number) =>
    act(() =>
      tree!.root.findAllByType("ScrollView" as never)[0]!.props.onScroll({
        nativeEvent: {
          contentOffset: { y },
          layoutMeasurement: { height: 600 },
          contentSize: { height: 3000 },
        },
      }),
    );

  it("draws it under a tab's own screen, with that screen's button and no Back", async () => {
    await draw(chat);
    expect(bar()).toMatchObject({ current: "chat", away: false });
    expect(find(/^Back/)).toEqual([]);
    await press("New event");
    expect(newEvent).toHaveBeenCalledTimes(1);
    await press("Calendar");
    expect(navigate.mock.calls).toEqual([["calendar"]]);
  });

  it("goes to a tab by the tabs in front, after others took their place", async () => {
    await draw(chat);
    // Someone changed chapter: the same tab, in a new set of them.
    const fresh = vi.fn();
    navigations.set("again", { ...fakeNavigation(), navigate: fresh });
    await draw({ ...chat, name: "again" });
    await press("Calendar");
    expect(fresh.mock.calls).toEqual([["calendar"]]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("folds it as that screen is read down, and opens it at the top", async () => {
    await draw(chat);
    scroll(0);
    scroll(200);
    expect(bar()!.folded).toBe(true);
    scroll(0);
    expect(bar()!.folded).toBe(false);
  });

  it("gives an opened page Back and its own button, and the tab its bar again after", async () => {
    await draw(chat);
    scroll(0);
    scroll(200);
    await draw(chat, opened({ backTo: "Chat" }));
    expect(bar()).toMatchObject({ away: false, main: null });
    expect(find("New event")).toEqual([]);
    await press("Back to Chat");
    expect(vi.mocked(useRouter)().back).toHaveBeenCalledTimes(1);

    await draw(chat);
    vi.setSystemTime(Date.now() + 1000);
    expect(find(/^Back/)).toEqual([]);
    // As it was left: folded, with the tab's button and its places.
    expect(bar()).toMatchObject({
      current: "chat",
      opened: false,
      folded: true,
    });
    await press("New event");
    expect(newEvent).toHaveBeenCalledTimes(1);
    await press("Calendar");
    expect(navigate.mock.calls).toEqual([["calendar"]]);
  });

  it("sends it away under a page with no bar of its own", async () => {
    await draw(chat);
    await draw(chat, page(null));
    expect(bar()!.away).toBe(true);
    await draw(chat);
    expect(bar()!.away).toBe(false);
  });

  it("keeps Back on an opened page that failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Fails(): React.ReactNode {
      throw new Error("boom");
    }
    await draw(chat);
    await draw(chat, page(<Fails />));
    expect(screenText(tree!)).toContain(FRAPP_ERROR_WORDS.broke);
    expect(bar()!.away).toBe(false);
    await press("Back");
    expect(vi.mocked(useRouter)().back).toHaveBeenCalledTimes(1);
    vi.mocked(console.error).mockRestore();
  });
});
