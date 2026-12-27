import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo } from "react-native";
import { withSequence } from "react-native-reanimated";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));

import { color } from "@repo/theme/phone";
import { CodeBoxes, ONE_TIME_CODE_AUTOFILL } from "./code-boxes";
import { OnHouseProvider } from "@repo/ui/phone/stands-on";
import { FrappUi } from "./provider";
import { flatStyle } from "@/test/flat-style";

describe("an emailed code, a box for each digit", () => {
  let tree: ReactTestRenderer | undefined;
  const onChange = vi.fn();
  const draw = (
    props: Partial<Parameters<typeof CodeBoxes>[0]> = {},
    onHouse = true,
  ) =>
    act(() => {
      const drawn = (
        <FrappUi>
          <OnHouseProvider value={onHouse}>
            <CodeBoxes
              value=""
              onChange={onChange}
              length={6}
              label="6-digit code"
              {...props}
            />
          </OnHouseProvider>
        </FrappUi>
      );
      if (tree) tree.update(drawn);
      else tree = create(drawn);
    });
  const field = () =>
    tree!.root.find((node) => (node.type as unknown) === "TextInput");
  /** Each box's edge, by what it says. */
  const edges = () =>
    Array.from({ length: 6 }, (_, at) => {
      const [box] = tree!.root.findAll(
        (node) =>
          typeof node.type === "string" &&
          node.props.testID === `code-box-${at}`,
      );
      return flatStyle(box!.props.style).borderColor;
    });

  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("is one field to a screen reader and the keyboard, which offers it from Mail", () => {
    draw({ autoFocus: true });
    expect(field().props).toMatchObject({
      accessibilityLabel: "6-digit code",
      autoFocus: true,
      keyboardType: "number-pad",
      ...ONE_TIME_CODE_AUTOFILL,
    });
  });

  it("is there to iOS, which passes over a field too faint to press, and draws nothing", () => {
    draw();
    const style = flatStyle(field().props.style);
    // iOS keeps opacity in 32 bits, where 0.01 is a hair under its own floor.
    expect(Math.fround(style.opacity as number)).toBeGreaterThanOrEqual(0.01);
    expect(style.opacity).toBeLessThanOrEqual(0.02);
    expect(style.color).toBe(color.clear);
  });

  it("types after the last digit, whichever box was pressed", () => {
    draw({ value: "48" });
    expect(field().props.selection).toEqual({ start: 2, end: 2 });
  });

  it("takes the digits out of whatever was pasted, and no more than it holds", () => {
    draw();
    // Cut to six by the field itself, "Your code: 482 913" would hold no digit.
    expect(field().props.maxLength).toBeUndefined();
    act(() => field().props.onChangeText("Your code: 482 913 7"));
    expect(onChange).toHaveBeenCalledWith("482913");
    draw({ value: "48" });
    act(() => field().props.onChangeText("48Your code: 482 913"));
    expect(onChange).toHaveBeenLastCalledWith("482913");
  });

  it("edges a filled box in Frapp's gold, and the next one in the text's colour", () => {
    draw({ value: "48", autoFocus: true });
    expect(edges()).toEqual([
      color.houseGold,
      color.houseGold,
      color.text,
      color.controlEdge,
      color.controlEdge,
      color.controlEdge,
    ]);
    act(() => field().props.onBlur());
    expect(edges()[2]).toBe(color.controlEdge);
  });

  it("is all gold while it is checked, and never made read-only, which would put the keyboard away", () => {
    draw({ value: "482913", checking: true, autoFocus: true });
    expect(new Set(edges())).toEqual(new Set([color.houseGold]));
    expect(field().props.editable).not.toBe(false);
    expect(field().props.accessibilityState).toEqual({ busy: true });
  });

  it("is a plain field away from the house, edged where the next digit goes or when it is wrong", () => {
    draw({ value: "48", autoFocus: true }, false);
    const [first, , next, after] = edges();
    expect([first, after]).toEqual([color.clear, color.clear]);
    expect([color.clear, color.text]).not.toContain(next);
    draw({ value: "", invalid: true }, false);
    const [again, ...wrong] = edges();
    // The first is still where the next one is typed.
    expect(again).toBe(next);
    expect(new Set(wrong)).toEqual(new Set([color.badEdge]));
  });

  it("hands over the code as its last digit goes in, and takes no more while it is checked", () => {
    const onComplete = vi.fn();
    draw({ value: "48291", onComplete });
    act(() => field().props.onChangeText("48291"));
    expect(onComplete).not.toHaveBeenCalled();
    act(() => field().props.onChangeText("482913"));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith("482913");
    onChange.mockClear();
    draw({ value: "482913", checking: true, onComplete });
    act(() => field().props.onChangeText("48291"));
    expect(onChange).not.toHaveBeenCalled();
    // A seventh digit is not the code again.
    draw({ value: "482913", onComplete });
    act(() => field().props.onChangeText("4829137"));
    expect(onChange).not.toHaveBeenCalled();
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("shakes once for each wrong code, and not at all with Reduce Motion", async () => {
    draw({ wrong: 1 });
    // It opened after a wrong one: nothing has just happened.
    expect(withSequence).not.toHaveBeenCalled();
    draw({ wrong: 2 });
    draw({ wrong: 2, value: "4" });
    expect(withSequence).toHaveBeenCalledTimes(1);

    act(() => tree!.unmount());
    tree = undefined;
    vi.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(
      true,
    );
    draw({ wrong: 2 });
    await act(async () => undefined);
    draw({ wrong: 3 });
    expect(withSequence).toHaveBeenCalledTimes(1);
  });
});
