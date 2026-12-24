import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Text } from "react-native";
import { REAL_NAME_COPY, START_WORDS } from "@repo/validation";
import { flatStyle } from "@/test/flat-style";
import { color } from "../theme";
import { Field, TextField } from "../ui/field";
import { FrappUi } from "../ui/provider";
import { Later, LaterPair, Refused } from "./words";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

const said = vi.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);

describe("the words of a step", () => {
  let tree: ReactTestRenderer | undefined;
  const draw = (children: React.ReactNode) =>
    act(() => {
      const drawn = <FrappUi>{children}</FrappUi>;
      if (tree) tree.update(drawn);
      else tree = create(drawn);
    });
  beforeEach(() => said.mockClear());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  describe("a refusal", () => {
    const line = () => tree!.root.findByType(Refused).findByType(Text).props;
    const step = (refusal: string | null) => (
      <>
        <Field label={REAL_NAME_COPY.firstLabel} wrong={refusal}>
          <TextField value="Casey 2" />
        </Field>
        <Refused>{refusal}</Refused>
      </>
    );

    it("has its line before it says anything, so nothing moves for it (#8311)", () => {
      draw(step(null));
      const before = line();
      expect(before).toMatchObject({ children: "\u00a0", accessible: false });
      draw(step(REAL_NAME_COPY.notAName));
      expect(line()).toMatchObject({
        children: REAL_NAME_COPY.notAName,
        accessible: true,
        style: before.style,
      });
    });

    it("is said once, on an iPhone too, and marks its field", () => {
      draw(step(null));
      draw(step(REAL_NAME_COPY.notAName));
      draw(step(REAL_NAME_COPY.notAName));
      expect(said).toHaveBeenCalledExactlyOnceWith(REAL_NAME_COPY.notAName, {
        queue: true,
      });
      const field = tree!.root.find(
        (node) => (node.type as unknown) === "TextInput",
      );
      expect(field.props.accessibilityLabel).toBe(
        `${REAL_NAME_COPY.firstLabel}, ${REAL_NAME_COPY.notAName}`,
      );
      expect(flatStyle(field.props.style).borderColor).toBe(color.badEdge);
    });
  });

  it("puts two ways on under each other where the text is too large for both", () => {
    draw(
      <LaterPair>
        <Later label={START_WORDS.haveLink} onPress={() => undefined} />
        <Later label={START_WORDS.startCouncil} onPress={() => undefined} />
      </LaterPair>,
    );
    const parts = () =>
      tree!.root
        .findByType(LaterPair)
        .findAll((node) => (node.type as unknown) === "View")
        .map(({ props }) => ({
          onLayout: props.onLayout,
          style: flatStyle(props.style),
        }));
    expect(parts().some(({ style }) => style.flexWrap === "wrap")).toBe(true);
    const lines = () =>
      parts().filter(({ style }) => style.backgroundColor === color.lineStrong)
        .length;
    expect(lines()).toBe(1);
    const second = parts().find(({ onLayout }) => onLayout)!;
    act(() => second.onLayout({ nativeEvent: { layout: { y: 38 } } }));
    expect(lines()).toBe(0);
  });
});
