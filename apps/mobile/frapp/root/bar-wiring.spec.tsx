import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NavigationContext } from "expo-router/react-navigation";

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { Bar } from "@/frapp/ui/bar";
import { BarHost } from "@/frapp/ui/bar-host";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { pressByLabel } from "@/test/press-by-label";
import { frappStackScreenLayout, frappTabScreenLayout } from "./frapp-error";

const PLACES = [
  { key: "chat", label: "Chat", symbol: "chat" },
  { key: "calendar", label: "Calendar", symbol: "calendar" },
] as const;

/**
 * The bar over the app's own screens, put together as the app does: the
 * layouts hand a screen its place, the screen its button and its scrolling,
 * and the bar goes to another tab by the navigator in front (#9140).
 */
describe("the bar over the app's screens", () => {
  let tree: ReactTestRenderer | undefined;
  const navigate = vi.fn();
  const navigation = {
    navigate,
    isFocused: () => true,
    addListener: () => () => {},
  };
  const { press } = pressByLabel(() => tree!);
  const newEvent = vi.fn();
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (layout: typeof frappStackScreenLayout, name: string) => {
    const ui = (
      <NavigationContext value={navigation as never}>
        <FrappUi>
          <BarHost
            draw={({ place, toPlace, main, away, folded, onUnfold }) => (
              <Bar
                line={{ words: ["Search"], label: "Search", onPress: vi.fn() }}
                main={main}
                places={PLACES}
                current={place}
                onPlace={toPlace}
                folded={folded}
                onUnfold={onUnfold}
                away={away}
              />
            )}
          >
            {layout({
              route: { name },
              navigation: { addListener: () => () => {} },
              children: (
                <Screen
                  main={{
                    label: "New event",
                    symbol: "addToCalendar",
                    onPress: newEvent,
                  }}
                >
                  {null}
                </Screen>
              ),
            })}
          </BarHost>
        </FrappUi>
      </NavigationContext>
    );
    await act(async () => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
  };
  const bar = () => tree!.root.findAllByType(Bar)[0]?.props;
  const scroll = (y: number) =>
    act(() =>
      tree!.root.findByType("ScrollView" as never).props.onScroll({
        nativeEvent: {
          contentOffset: { y },
          layoutMeasurement: { height: 600 },
          contentSize: { height: 3000 },
        },
      }),
    );

  it("draws it under a tab's own screen, with that screen's button", async () => {
    await draw(frappTabScreenLayout, "chat");
    expect(bar()).toMatchObject({ current: "chat", away: false });
    await press("New event");
    expect(newEvent).toHaveBeenCalledTimes(1);
    await press("Calendar");
    expect(navigate.mock.calls).toEqual([["calendar"]]);
  });

  it("folds it as that screen is read down, and opens it at the top", async () => {
    await draw(frappTabScreenLayout, "chat");
    scroll(0);
    scroll(200);
    expect(bar()!.folded).toBe(true);
    scroll(0);
    expect(bar()!.folded).toBe(false);
  });

  it("sends it away under a pushed screen", async () => {
    await draw(frappTabScreenLayout, "chat");
    await draw(frappStackScreenLayout, "channel");
    expect(bar()!.away).toBe(true);
  });
});
