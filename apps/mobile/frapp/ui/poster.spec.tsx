import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const INSETS = vi.hoisted(() => ({ top: 0, right: 0, bottom: 0, left: 0 }));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => INSETS,
}));

import { Text, View } from "react-native";
import { coverShade } from "@repo/theme/phone";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { PhotoFade } from "./photo-fade";
import { Poster } from "./poster";

/**
 * A photo across the top of a screen, for your Profile and an album: how
 * tall it is, and the ground laid over it so the clock and the name on it
 * read.
 */
let tree: ReactTestRenderer | undefined;
const draw = (ui: React.ReactElement) =>
  act(() => {
    tree = create(ui);
  });
const stops = () =>
  tree!.root
    .findAllByType("Stop" as never)
    .map(({ props }) => [Number(props.offset), props.stopOpacity]);

beforeEach(() => {
  INSETS.top = 0;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("Poster", () => {
  it("is a little taller than the screen is wide, the photo under the fade and the words over it", () => {
    draw(
      <Poster over={<Text>Spring formal</Text>}>
        <View testID="photo" />
      </Poster>,
    );
    const poster = tree!.toJSON() as unknown as {
      props: { style: unknown };
      children: { type: string; props: { testID?: string } }[];
    };
    expect(flatStyle(poster.props.style).height).toBe(442);
    expect(
      poster.children.map((child) => child.props.testID ?? child.type),
    ).toEqual(["photo", "Svg", "Text"]);
    expect(screenText(tree!)).toBe("Spring formal");
  });

  it("is dark under the clock, clear in the middle, and the ground at its foot, however tall the status bar is", () => {
    draw(<Poster>{null}</Poster>);
    const [clock, clear, still, foot] = stops();
    expect(clock).toEqual([0, 0.45]);
    expect(clear![1]).toBe(0);
    expect(still).toEqual([0.55, 0]);
    expect(foot).toEqual([1, 1]);
    act(() => tree!.unmount());
    INSETS.top = 59;
    draw(<Poster>{null}</Poster>);
    // The dark reaches further down under a taller status bar.
    expect(stops()[1]![0]).toBeGreaterThan(clear![0]!);
  });

  it("fades as it is told to when more than one line stands on it", () => {
    draw(<Poster shade={coverShade.poster}>{null}</Poster>);
    expect(stops()).toEqual([
      [0, 0.45],
      [expect.any(Number), 0],
      ...coverShade.poster.map(({ at, dark }) => [at, dark]),
    ]);
  });
});

describe("PhotoFade", () => {
  it("takes no touches, and draws its own gradient beside another's", () => {
    draw(
      <>
        <PhotoFade stops={coverShade.tile} />
        <PhotoFade stops={coverShade.tile} />
      </>,
    );
    const names = tree!.root.findAllByType("Svg" as never).map((fade) => {
      expect(fade.props.pointerEvents).toBe("none");
      const { id } = fade.findByType("LinearGradient" as never).props;
      expect(fade.findByType("Rect" as never).props.fill).toBe(`url(#${id})`);
      return id as string;
    });
    expect(new Set(names).size).toBe(2);
  });
});
