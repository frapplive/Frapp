import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollView, Text } from "react-native";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
const push = vi.hoisted(() => vi.fn());
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push }),
}));

import { Gallery } from "@/frapp/gallery/gallery";
import { scrollbar } from "@/frapp/theme";
import { FrappUi } from "@/frapp/ui/provider";

/**
 * The gallery (#6446) is the one screen Paul looks at to pass Stage 1. This
 * holds only that each of its four views draws and shows what it promises;
 * how it looks is checked on a phone.
 */
describe("the gallery", () => {
  let tree: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const texts = () =>
    tree!.root
      .findAllByType(Text)
      .map((node) => [node.props.children].flat().join(""));
  const tab = (label: string) =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityRole === "tab" &&
        node.props.accessibilityLabel === label,
    );

  it.each([
    [
      "Controls",
      ["Glass", "Buttons", "Icon buttons", "Status symbols", "Faces", "Chips"],
    ],
    [
      "Lists",
      [
        "Section header",
        "Rows",
        "Tabs",
        "Empty, loading, and a part that failed",
      ],
    ],
    [
      "Forms",
      [
        "Fields",
        "Bullet box",
        "Search",
        "Pickers",
        "Date and time",
        "Choice",
        "Radio rows",
        "Filter",
        "What the system draws",
      ],
    ],
    ["Layers", ["Headers", "Menu", "Sheet, dialog and toast", "Tab bar"]],
    ["House", ["House of rooms", "House layouts", "Frame budget"]],
  ])("draws its %s view, every section of it", async (view, sections) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Gallery />
        </FrappUi>,
      );
    });
    act(() => tab(view).props.onPress());
    expect(tab(view).props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(texts()).toEqual(expect.arrayContaining(sections));
  });

  it("opens Appearance from its menu, to try a set on every component (#6720)", async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Gallery />
        </FrappUi>,
      );
    });
    const pressable = (label: string) =>
      tree!.root.find(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          node.props.accessibilityLabel === label,
      );
    // A menu opens where the press landed.
    const at = { nativeEvent: { pageX: 0, pageY: 0 } };
    await act(async () => pressable("More for Gallery").props.onPress(at));
    await act(async () => pressable("Appearance").props.onPress(at));
    expect(push.mock.calls).toEqual([["/x/settings-page?page=appearance"]]);
  });

  it("scrolls under a light indicator, never the iPhone's black one (#6721)", async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Gallery />
        </FrappUi>,
      );
    });
    // The gallery's page is the shared `Screen`.
    const scrolls = tree!.root.findAllByType(ScrollView);
    expect(scrolls.length).toBeGreaterThan(0);
    expect(scrolls[0].props.indicatorStyle).toBe(scrollbar.indicatorOnPhone);
  });
});
