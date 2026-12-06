import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Text } from "react-native";

const state = vi.hoisted(() => ({ fontScale: 1 }));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    useWindowDimensions: () => ({
      ...reactNativeStub.useWindowDimensions(),
      fontScale: state.fontScale,
    }),
  };
});
vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { PRODUCTION_APP_ORIGIN } from "@repo/validation";
import { type as typeRoles } from "@repo/theme/tokens";
import { emoji as emojiSize, text } from "@/frapp/theme";
import { Emoji, emojiImageUrl, emojiText } from "@/frapp/ui/emoji";
import { Header } from "@/frapp/ui/header";
import { Row } from "@/frapp/ui/row";
import { SectionHeader } from "@/frapp/ui/section-header";
import { screenText } from "@/test/screen-text";

const images = (tree: ReactTestRenderer) =>
  tree.root.findAllByType("ExpoImage" as never);

/**
 * Emoji on the phone draw as Noto's images, fetched from Frapp's own web
 * address (#6735), with the system's glyph for one that can't load.
 */
describe("Emoji on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (node: React.ReactElement) => {
    act(() => {
      tree = create(node);
    });
    return tree!;
  };
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.unstubAllEnvs();
    state.fontScale = 1;
  });

  it("asks Frapp's own web address for the image web draws", () => {
    expect(emojiImageUrl("🎉")).toBe(
      `${PRODUCTION_APP_ORIGIN}/emoji/16.0.0/1f389.png`,
    );
    vi.stubEnv("EXPO_PUBLIC_APP_URL", "https://app.staging.frapp.live/");
    expect(emojiImageUrl("👍🏽")).toBe(
      "https://app.staging.frapp.live/emoji/16.0.0/1f44d-1f3fd.png",
    );
  });

  it("draws the image at its text's size, kept on the phone, unseen by a screen reader", () => {
    const [image] = images(
      draw(
        <Text>
          <Emoji emoji="🎉" role="title" />
        </Text>,
      ),
    );
    expect(image!.props.source).toBe(emojiImageUrl("🎉"));
    expect(image!.props.cachePolicy).toBe("memory-disk");
    expect(image!.props.accessible).toBe(false);
    const style = Object.assign({}, ...[image!.props.style].flat());
    const side = typeRoles.title.size * emojiSize.inText;
    expect(style).toMatchObject({ width: side, height: side });
  });

  it("grows with the system's text size, as the words around it do", () => {
    state.fontScale = 1.5;
    const [image] = images(
      draw(
        <Text>
          <Emoji emoji="🎉" />
        </Text>,
      ),
    );
    const style = Object.assign({}, ...[image!.props.style].flat());
    expect(style.width).toBe(typeRoles.body.size * 1.5 * emojiSize.inText);
  });

  it("leaves the system's glyph when the image can't load, and tries the next emoji afresh", () => {
    const drawn = draw(
      <Text>
        <Emoji emoji="🫠" />
      </Text>,
    );
    expect(screenText(drawn)).toBe("");
    act(() => images(drawn)[0]!.props.onError());
    expect(images(drawn)).toHaveLength(0);
    expect(screenText(drawn)).toBe("🫠");
    act(() =>
      drawn.update(
        <Text>
          <Emoji emoji="🎉" />
        </Text>,
      ),
    );
    expect(images(drawn)[0]!.props.source).toBe(emojiImageUrl("🎉"));
  });

  it("draws each emoji in a text as its image, and leaves plain text alone", () => {
    const drawn = draw(<Text>{emojiText("go team 🎉 ©")}</Text>);
    expect(images(drawn).map((image) => image.props.source)).toEqual([
      emojiImageUrl("🎉"),
    ]);
    expect(screenText(drawn)).toBe("go team  ©");
    const plain = draw(<Text>{emojiText("go team")}</Text>);
    expect(images(plain)).toHaveLength(0);
    expect(screenText(plain)).toBe("go team");
  });

  it("draws an emoji in a row's title, and still names the row with the characters", () => {
    const drawn = draw(<Row title="🎉 socials" onOpen={vi.fn()} />);
    expect(images(drawn).map((image) => image.props.source)).toEqual([
      emojiImageUrl("🎉"),
    ]);
    expect(
      drawn.root.findByProps({ accessibilityRole: "button" }).props
        .accessibilityLabel,
    ).toBe("🎉 socials");
  });

  it("draws an emoji in a section's title, folding or not, read out with the characters", () => {
    for (const fold of [undefined, vi.fn()]) {
      const drawn = draw(
        <SectionHeader title="🎉 Socials" onFoldedChange={fold} />,
      );
      expect(images(drawn).map((image) => image.props.source)).toEqual([
        emojiImageUrl("🎉"),
      ]);
      const heading = drawn.root.findByProps({ accessibilityRole: "header" });
      expect(heading.props.accessibilityLabel).toBe("🎉 Socials");
      // A View is read by its label only when it is one element.
      if ((heading.type as unknown) === "View") {
        expect(heading.props.accessible).toBe(true);
      }
    }
  });

  it("draws an emoji in a screen's title at the title's size, read out with the characters", () => {
    const sizes = [
      ["none", "displayLarge"],
      ["back", "display"],
      ["close", "displaySmall"],
    ] as const;
    for (const [lead, role] of sizes) {
      const drawn = draw(<Header lead={lead} title="🏈 game day" />);
      const [image] = images(drawn);
      const style = Object.assign({}, ...[image!.props.style].flat());
      expect(style.width).toBe(typeRoles[role].size * emojiSize.inText);
      const title = drawn.root.findByProps({ accessibilityRole: "header" });
      expect(title.props.accessibilityLabel).toBe("🏈 game day");
      expect(Object.assign({}, ...[title.props.style].flat())).toMatchObject(
        text(role),
      );
      act(() => drawn.unmount());
    }
    tree = undefined;
  });

  it("names a title that opens something with the characters too", () => {
    const drawn = draw(<Header title="🏈 Alpha" onTitle={vi.fn()} />);
    expect(images(drawn)).toHaveLength(1);
    expect(
      drawn.root.findByProps({ accessibilityRole: "header" }).props
        .accessibilityLabel,
    ).toBe("🏈 Alpha");
  });
});
