import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo } from "react-native";
import { REAL_NAME_COPY } from "@repo/validation";
import { flatStyle } from "@/test/flat-style";
import { screenText } from "@/test/screen-text";
import { color } from "@repo/theme/phone";
import { Field, TextField } from "@repo/ui/phone/field";
import { OnHouseProvider } from "@repo/ui/phone/stands-on";
import { FrappUi } from "../ui/provider";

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

  it("says what a field refused in its label's place, once, and marks it", () => {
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
