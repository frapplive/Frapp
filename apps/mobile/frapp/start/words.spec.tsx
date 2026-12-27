import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Text } from "react-native";
import { EMAIL_CODE_COPY } from "@repo/hooks/auth-error-copy";
import { REAL_NAME_COPY, START_WORDS } from "@repo/validation";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { color } from "@repo/theme/phone";
import { Field, TextField } from "@repo/ui/phone/field";
import { OnHouseProvider } from "@repo/ui/phone/stands-on";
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
    it("of a code has its line before it says anything, so nothing moves for it (#8311)", () => {
      const line = () => tree!.root.findByType(Refused).findByType(Text).props;
      draw(<Refused>{null}</Refused>);
      const before = line();
      expect(before).toMatchObject({ children: "\u00a0", accessible: false });
      draw(<Refused>{EMAIL_CODE_COPY.wrongCode}</Refused>);
      expect(line()).toMatchObject({
        children: EMAIL_CODE_COPY.wrongCode,
        accessible: true,
        style: before.style,
      });
    });

    it("of a field takes its label's place, is said once, and marks it", () => {
      const boxes = (wrong: string | null) => (
        <OnHouseProvider value>
          <Field label={REAL_NAME_COPY.firstLabel} wrong={wrong}>
            <TextField value="Casey 2" />
          </Field>
        </OnHouseProvider>
      );
      draw(boxes(null));
      expect(screenText(tree!)).toBe(REAL_NAME_COPY.firstLabel);
      draw(boxes(REAL_NAME_COPY.notAName));
      draw(boxes(REAL_NAME_COPY.notAName));
      expect(screenText(tree!)).toBe(REAL_NAME_COPY.notAName);
      expect(said).toHaveBeenCalledExactlyOnceWith(REAL_NAME_COPY.notAName, {
        queue: true,
      });
      const field = tree!.root.find(
        (node) => (node.type as unknown) === "TextInput",
      );
      expect(field.props.accessibilityLabel).toBe(
        `${REAL_NAME_COPY.firstLabel}, ${REAL_NAME_COPY.notAName}`,
      );
      expect(flatStyle(field.props.style).borderColor).toBe(color.bad);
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
