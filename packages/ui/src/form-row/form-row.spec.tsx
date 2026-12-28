import { Pressable, TextInput } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, drawnAlike, words } from "../../testing/parts";
import { formRowLook } from "./form-row.look";
import * as phone from "./form-row.phone";
import { formRowStates, typeRowStates } from "./form-row.states";
import * as web from "./form-row.web";

const TOUCH = { by: "touch" } as const;

describe.each(Object.entries(formRowStates))("a row: %s", (_, state) => {
  it("names what it holds, with what is wrong under it", () => {
    const onWeb = draw(web.FormRow, { ...state, children: <b /> });
    const onPhone = draw(phone.FormRow, { ...state, children: <b /> });
    const drawn = drawnAlike(formRowLook, onWeb, onPhone, undefined, TOUCH);
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    const said = [state.title, state.error].filter(Boolean);
    expect(words(onWeb)).toEqual(said);
    expect(words(onPhone)).toEqual(said);
  });
});

describe.each(Object.entries(typeRowStates))("typed: %s", (_, state) => {
  it("is its name and its value, in one look on both", () => {
    const onChange = vi.fn();
    const onWeb = draw(web.TypeRow, { ...state, onChange });
    const onPhone = draw(phone.TypeRow, { ...state, onChange });
    const drawn = drawnAlike(formRowLook, onWeb, onPhone, undefined, TOUCH);
    expect(drawn.onWeb).toEqual(drawn.onPhone);
    act(() =>
      onWeb.findByType("input").props.onChange({ target: { value: "A" } }),
    );
    act(() => onPhone.findByType(TextInput).props.onChangeText("B"));
    expect(onChange.mock.calls).toEqual([["A"], ["B"]]);
  });

  it("is read with what is wrong", () => {
    const { title, error = null } = state;
    const props = { ...state, onChange: vi.fn() };
    const onWeb = draw(web.TypeRow, props);
    const { "aria-describedby": by } = onWeb.findByType("input").props;
    expect(Boolean(by)).toBe(error !== null);
    if (error) {
      const wrong = onWeb.findByType("p").props;
      expect([wrong.id, wrong.children]).toEqual([by, error]);
    }
    const field = draw(phone.TypeRow, props).findByType(TextInput);
    expect(field.props.accessibilityLabel).toBe(
      error ? `${title}, ${error}` : title,
    );
  });
});

it("brings up the keyboard its kind of value needs", () => {
  const asked = (name: string) => {
    const props = { ...typeRowStates[name]!, onChange: vi.fn() };
    const field = draw(web.TypeRow, props).findByType("input").props;
    const entry = draw(phone.TypeRow, props).findByType(TextInput).props;
    return [field.inputMode ?? field.type, entry.keyboardType];
  };
  expect(asked("typed")).toEqual([undefined, undefined]);
  expect(asked("with something wrong")).toEqual(["numeric", "number-pad"]);
  expect(asked("a phone number")).toEqual(["tel", "phone-pad"]);
});

describe("on the phone", () => {
  const row = (long?: boolean) =>
    draw(phone.TypeRow, { ...typeRowStates.typed!, onChange: vi.fn(), long });

  it("is no stop of its own: its name is the field's", () => {
    expect(row().findByType(Pressable).props.accessible).toBe(false);
  });

  it("closes the keyboard on Return, and writes a new line in a long one", () => {
    const keys = [row(), row(true)].map((drawn) => {
      const { multiline, returnKeyType } = drawn.findByType(TextInput).props;
      return [multiline, returnKeyType];
    });
    expect(keys).toEqual([
      [false, "done"],
      [true, "default"],
    ]);
  });
});
