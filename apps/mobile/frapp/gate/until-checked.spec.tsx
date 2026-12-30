import { Text } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTROL_WORDS } from "@repo/validation";
import { GateOpenProvider } from "@repo/hooks/kept-gate";

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import {
  frappStackScreenLayout,
  frappTabScreenLayout,
} from "@/frapp/root/frapp-error";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Which screens a launch draws from the kept copy (#8691). */
describe("a screen while the access check is out", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = (
    layout: typeof frappStackScreenLayout,
    name: string,
    open: boolean,
    params?: object,
  ) => {
    const ui = (
      <GateOpenProvider value={open}>
        <FrappUi>
          {layout({
            route: { name, params },
            navigation: { addListener: () => () => {} },
            children: <Text>the screen</Text>,
          })}
        </FrappUi>
      </GateOpenProvider>
    );
    act(() => {
      if (tree) tree.update(ui);
      else tree = create(ui);
    });
    return screenText(tree!);
  };

  it.each([
    ["the tabs", frappStackScreenLayout, "(tabs)"],
    ["Chat", frappTabScreenLayout, "chat"],
    ["the Calendar", frappTabScreenLayout, "calendar"],
    ["a channel", frappStackScreenLayout, "channel"],
    ["Chapter settings", frappStackScreenLayout, "chapter-settings"],
    // It holds its own shape, under its name (`settings-list.spec.tsx`).
    ["a page of Settings", frappStackScreenLayout, "settings-page"],
  ])("draws %s", (_, layout, name) => {
    expect(draw(layout, name, false)).toContain("the screen");
  });

  it.each([
    ["Messages", frappTabScreenLayout, "messages"],
    ["Profile", frappTabScreenLayout, "profile"],
    ["an event", frappStackScreenLayout, "event"],
    ["Suggestions", frappStackScreenLayout, "suggestions"],
  ])("holds %s to its still shape, then draws it", (_, layout, name) => {
    expect(draw(layout, name, false)).not.toContain("the screen");
    expect(draw(layout, name, true)).toContain("the screen");
  });

  it("draws the first page of Resources and Photos, and nothing an address opens in them", () => {
    for (const name of ["resources", "photos"]) {
      expect(draw(frappStackScreenLayout, name, false)).toContain("the screen");
      expect(
        draw(frappStackScreenLayout, name, false, { folder: undefined }),
      ).toContain("the screen");
      expect(
        draw(frappStackScreenLayout, name, false, { folder: "House" }),
      ).not.toContain("the screen");
    }
  });

  it("keeps the way back on a pushed screen, and none on a tab", () => {
    const backs = () =>
      tree!.root.findAll(
        (node) =>
          node.props.accessibilityLabel === CONTROL_WORDS.back &&
          typeof node.props.onPress === "function",
      ).length;
    draw(frappStackScreenLayout, "event", false);
    expect(backs()).toBeGreaterThan(0);
    act(() => tree?.unmount());
    tree = undefined;
    draw(frappTabScreenLayout, "profile", false);
    expect(backs()).toBe(0);
  });
});
