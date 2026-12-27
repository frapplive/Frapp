import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TextInput } from "react-native";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { Field } from "@repo/ui/phone/field";
import { NumberField } from "@repo/ui/phone/number-field";
import { FrappUi } from "@/frapp/ui/provider";

let tree: ReactTestRenderer | null = null;

afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

function draw(node: React.ReactNode) {
  act(() => {
    tree = create(<FrappUi>{node}</FrappUi>);
  });
  return tree!.root.findByType(TextInput);
}

/** The number typed in a row (#7573), as web's. */
describe("NumberField", () => {
  it("names itself with its unit, on the number pad", () => {
    const box = draw(
      <NumberField
        label="Needs follow-up after"
        unit="days"
        value="3"
        onChange={vi.fn()}
      />,
    );
    expect(box.props.accessibilityLabel).toBe("Needs follow-up after (days)");
    expect(box.props.keyboardType).toBe("number-pad");
  });

  it("takes digits only, up to max's length", () => {
    const onChange = vi.fn();
    const box = draw(<NumberField value="" max={30} onChange={onChange} />);
    act(() => box.props.onChangeText("1a"));
    act(() => box.props.onChangeText("123"));
    act(() => box.props.onChangeText("12"));
    expect(onChange.mock.calls).toEqual([["12"]]);
  });

  it("takes a decimal point where the caller keeps one (#8758)", () => {
    const onChange = vi.fn();
    const box = draw(
      <NumberField
        value=""
        typed={(text) => text.replace(/[^\d.]/g, "")}
        onChange={onChange}
      />,
    );
    expect(box.props.keyboardType).toBe("decimal-pad");
    act(() => box.props.onChangeText("1.5h"));
    expect(onChange).toHaveBeenCalledWith("1.5");
  });

  it("commits on leaving and on Done", () => {
    const onCommit = vi.fn();
    const box = draw(
      <NumberField value="3" onChange={vi.fn()} onCommit={onCommit} />,
    );
    act(() => box.props.onBlur({}));
    act(() => box.props.onSubmitEditing({}));
    expect(onCommit).toHaveBeenCalledTimes(2);
  });

  it("gives Done to a form's own commit, leaving blur alone", () => {
    const onCommit = vi.fn();
    const onSubmit = vi.fn();
    const box = draw(
      <NumberField
        value="3"
        onChange={vi.fn()}
        onCommit={onCommit}
        onSubmit={onSubmit}
      />,
    );
    act(() => box.props.onSubmitEditing({}));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it("carries a row's standing error in its name", () => {
    const box = draw(
      <NumberField
        label="Needs follow-up after"
        unit="days"
        value="0"
        error="Pick from 1 to 60 days."
        onChange={vi.fn()}
      />,
    );
    expect(box.props.accessibilityLabel).toBe(
      "Needs follow-up after (days), Pick from 1 to 60 days.",
    );
  });

  it("takes its label and error from a Field", () => {
    const box = draw(
      <Field label="Points" error="Points must be a whole number">
        <NumberField value="" onChange={vi.fn()} />
      </Field>,
    );
    expect(box.props.accessibilityLabel).toBe(
      "Points, Points must be a whole number",
    );
  });
});
