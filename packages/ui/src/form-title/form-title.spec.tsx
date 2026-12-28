import { TextInput } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike } from "../../testing/parts";
import { formTitleLook } from "./form-title.look";
import { FormTitle as PhoneTitle } from "./form-title.phone";
import { formTitleStates } from "./form-title.states";
import { FormTitle as WebTitle } from "./form-title.web";

describe.each(Object.entries(formTitleStates))("%s", (_, state) => {
  it("is typed in one look on both, and named while it is blank", () => {
    const onChange = vi.fn();
    const web = draw(WebTitle, { ...state, onChange });
    const phone = draw(PhoneTitle, { ...state, onChange });
    const { onWeb, onPhone } = drawnAlike(formTitleLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    const blank = state.placeholder ?? state.label;
    expect(web.findByType("textarea").props).toMatchObject({
      "aria-label": state.label,
      placeholder: blank,
      value: state.value,
      maxLength: state.maxLength,
    });
    expect(phone.findByType(TextInput).props).toMatchObject({
      accessibilityLabel: state.label,
      placeholder: blank,
      value: state.value,
      maxLength: state.maxLength,
    });
  });
});

it("stays one line, whatever is pasted", () => {
  const onChange = vi.fn();
  const props = { ...formTitleStates.blank!, onChange };
  const web = draw(WebTitle, props).findByType("textarea");
  const phone = draw(PhoneTitle, props).findByType(TextInput);
  act(() => web.props.onChange({ target: { value: "Spring\nretreat" } }));
  act(() => phone.props.onChangeText("Spring\nretreat"));
  expect(onChange.mock.calls).toEqual([["Spring retreat"], ["Spring retreat"]]);
});
