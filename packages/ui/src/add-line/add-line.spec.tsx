import { TextInput } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
} from "../../testing/parts";
import { addLineLook } from "./add-line.look";
import { AddLine as PhoneLine } from "./add-line.phone";
import { addLineStates } from "./add-line.states";
import { AddLine as WebLine } from "./add-line.web";

describe.each(Object.entries(addLineStates))("%s", (_, state) => {
  const web = draw(WebLine, { ...state, onAdd: vi.fn() });
  const phone = draw(PhoneLine, { ...state, onAdd: vi.fn() });

  it("is a plus and a line to type on, on both", () => {
    const parts = ["frame", "symbol", "field"];
    expect(partsOnWeb(addLineLook, web)).toEqual(parts);
    expect(partsOnPhone(addLineLook, phone)).toEqual(parts);
    const { onWeb, onPhone } = drawnAlike(addLineLook, web, phone, undefined, {
      by: "touch",
    });
    expect(onWeb).toEqual(onPhone);
  });

  it("says what it is for, and whether it can be typed in", () => {
    expect(web.findByType("input").props).toMatchObject({
      "aria-label": state.label,
      placeholder: state.placeholder,
      disabled: state.disabled ?? false,
    });
    expect(phone.findByType(TextInput).props).toMatchObject({
      accessibilityLabel: state.label,
      placeholder: state.placeholder,
      editable: !state.disabled,
    });
  });
});

describe("adding", () => {
  const LINE = { label: "Add an agenda item", placeholder: "Add an item" };
  const onWeb = (onAdd: (text: string) => boolean) => {
    const drawn = draw(WebLine, { ...LINE, onAdd });
    return {
      type: (value: string) =>
        act(() =>
          drawn.findByType("input").props.onChange({ target: { value } }),
        ),
      enter: () =>
        act(async () =>
          drawn.findByType("form").props.onSubmit({ preventDefault: vi.fn() }),
        ),
      value: () => drawn.findByType("input").props.value,
    };
  };
  const onPhone = (onAdd: (text: string) => boolean) => {
    const drawn = draw(PhoneLine, { ...LINE, onAdd });
    const field = () => drawn.findByType(TextInput).props;
    return {
      type: (value: string) => act(() => field().onChangeText(value)),
      enter: () => act(async () => field().onSubmitEditing()),
      value: () => field().value,
    };
  };

  it.each([
    ["web", onWeb],
    ["the phone", onPhone],
  ])("goes once it is taken, and stays when it isn't, on %s", async (_, on) => {
    const onAdd = vi.fn(() => true);
    const line = on(onAdd);
    line.type("Spring housing forms");
    await line.enter();
    expect(onAdd).toHaveBeenCalledWith("Spring housing forms");
    expect(line.value()).toBe("");

    const refused = on(() => false);
    refused.type("Spring housing forms");
    await refused.enter();
    expect(refused.value()).toBe("Spring housing forms");
  });
});
