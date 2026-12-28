import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const INSETS = vi.hoisted(() => ({ top: 0, bottom: 0, left: 0, right: 0 }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => INSETS,
}));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { Text } from "react-native";
import { useRouter } from "expo-router";
import { backLabel, CONTROL_WORDS } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { pressNames } from "@/test/press-names";
import { drawnText } from "@/test/screen-text";
import { ConversationFrame } from "../chat/screen-channel";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { BarHost, BarPlaceContext, OPENED } from "@repo/ui/phone/bar-host";
import { Header } from "./header";
import { FrappUi } from "./provider";
import { Screen } from "./screen";
import { WayBackPlace } from "@repo/ui/phone/way-back";

let tree: ReactTestRenderer | undefined;
const draw = (ui: React.ReactElement) =>
  act(() => {
    const whole = <FrappUi>{ui}</FrappUi>;
    if (tree) tree.update(whole);
    else tree = create(whole);
  });
/** A page as the navigators' layouts put it: opened over the tabs, or a tab. */
const page = (
  bar: BarAsks = {},
  place: string | typeof OPENED = OPENED,
  header: React.ReactNode = <Header title="Resources" />,
) =>
  draw(
    <BarPlaceContext value={place}>
      <Screen header={header} bar={bar}>
        <Text>The page</Text>
      </Screen>
    </BarPlaceContext>,
  );
const backs = () =>
  tree!.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      /^Back/.test(node.props.accessibilityLabel ?? ""),
  );
const press = () => act(() => backs()[0]!.props.onPress());
const { back } = vi.mocked(useRouter)();

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  INSETS.top = 59;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
  vi.useRealTimers();
  INSETS.top = 0;
});

describe("the way back at an opened page's top left", () => {
  it("is on a page that asks for nothing, under the clock, and goes back", () => {
    page();
    expect(backs().map((node) => node.props.accessibilityLabel)).toEqual([
      CONTROL_WORDS.back,
    ]);
    const styles = [backs()[0]!.props.style({ pressed: false })].flat();
    expect(flatStyle(styles)).toMatchObject({
      position: "absolute",
      left: 0,
      top: INSETS.top + space[1],
      height: size.touch,
      minWidth: size.touch,
    });
    expect(pressNames(tree!.root)).toContain("Back");
    press();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("goes back once for a double tap", () => {
    page();
    press();
    press();
    expect(back).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(500));
    press();
    expect(back).toHaveBeenCalledTimes(2);
  });

  it("says where it goes when the page knows, and does what the page asks", () => {
    const onBack = vi.fn();
    page({ backTo: "Calendar", onBack });
    expect(backs()[0]!.props.accessibilityLabel).toBe(backLabel("Calendar"));
    press();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
  });

  it("asks a page with work on it before it takes it away", () => {
    const guard = vi.fn<(leave: () => void) => void>();
    page({ guard });
    press();
    expect(back).not.toHaveBeenCalled();
    guard.mock.calls[0]![0]();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("is not on a tab's own screen, unless that screen asks for one", () => {
    page({}, "profile");
    expect(backs()).toEqual([]);
    page({ onBack: vi.fn(), backTo: "Profile" }, "profile");
    expect(backs()).toHaveLength(1);
  });

  it("is not on the gate's own screen, which nothing is under", () => {
    draw(
      <BarHost draw={() => null}>
        <Screen>{null}</Screen>
      </BarHost>,
    );
    expect(backs()).toEqual([]);
  });

  it("is not on a page that is changing something: Cancel leaves it", () => {
    page({ onCancel: vi.fn() });
    expect(backs()).toEqual([]);
  });

  it("has the page's name start after it, and a line of its own over a page with no name", () => {
    /** How far in the name's line starts, or `undefined` for its edge. */
    const nameStarts = () => {
      const [title] = tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.props.accessibilityRole === "header",
      );
      for (let node = title!.parent; node; node = node.parent) {
        const { paddingLeft } = flatStyle(node.props.style ?? {});
        if (typeof paddingLeft === "number") return paddingLeft;
      }
      return undefined;
    };
    page({}, "chat");
    expect(nameStarts()).toBeUndefined();
    page();
    expect(nameStarts()).toBeGreaterThanOrEqual(size.iconLarge);
    const lines = () =>
      tree!.root.findAll(
        (node) =>
          (node.type as unknown) === "View" &&
          JSON.stringify(flatStyle(node.props.style ?? {})) ===
            JSON.stringify({ height: size.touch }),
      ).length;
    expect(lines()).toBe(0);
    page({}, OPENED, null);
    expect(lines()).toBe(1);
    draw(<ConversationFrame>{null}</ConversationFrame>);
    expect(lines()).toBe(1);
    // An album's cover runs up under it, so it takes no line there.
    draw(<Screen bleed>{null}</Screen>);
    expect(lines()).toBe(0);
    expect(backs()).toHaveLength(1);
  });

  it("wears what is new where it leads, says it, and draws nothing at zero", () => {
    const at = (value: number) =>
      draw(
        <WayBackPlace
          back={{
            spoken: backLabel("Chat"),
            onPress: vi.fn(),
            count: { value, spoken: `${value} new` },
          }}
        >
          {() => null}
        </WayBackPlace>,
      );
    at(3);
    expect(backs()[0]!.props.accessibilityLabel).toBe("Back to Chat, 3 new");
    expect(drawnText(backs()[0]!)).toContain("3");
    at(0);
    expect(backs()[0]!.props.accessibilityLabel).toBe("Back to Chat");
    expect(drawnText(backs()[0]!)).not.toContain("0");
  });
});

describe("the page's small name, once its own has scrolled away", () => {
  const small = () =>
    tree!.root
      .findByProps({ testID: "top-shade" })
      .findAllByType(Text)
      .map(drawnText);

  it("is the page's own, and only where there is a way back beside it", () => {
    page();
    expect(small()).toEqual(["Resources"]);
    page({}, "chat");
    expect(small()).toEqual([]);
    page({}, OPENED, null);
    expect(small()).toEqual([]);
  });
});
