import { MINUTES_PAGE_EDITOR_COPY } from "@repo/validation";
import { useState } from "react";
import { Pressable, TextInput } from "react-native";
import { act } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { draw, partsOnPhone, partsOnWeb, words } from "../../testing/parts";
import { pointsLook } from "../points/points.look";
import { BulletBox as PhoneBox } from "./bullet-box.phone";
import { bulletBoxStates } from "./bullet-box.states";
import { BulletBox as WebBox } from "./bullet-box.web";

describe.each(Object.entries(bulletBoxStates))(
  "%s",
  (_, { props, lines, says }) => {
    const web = draw(WebBox, { ...props, onChange: vi.fn() });
    const phone = draw(PhoneBox, { ...props, onChange: vi.fn() });

    it("is a point for each line on both", () => {
      const parts = [
        "frame",
        ...lines.flatMap(() => ["point", "mark", "dot", "said", "words"]),
      ];
      expect(partsOnWeb(pointsLook, web)).toEqual(parts);
      expect(partsOnPhone(pointsLook, phone)).toEqual(parts);
      const onWeb = web.findAllByType("textarea");
      const onPhone = phone.findAllByType(TextInput);
      expect(onWeb.map((at) => at.props.value)).toEqual(lines);
      expect(onPhone.map((at) => at.props.value)).toEqual(lines);
      expect(onWeb[0]!.props).toMatchObject({
        placeholder: says,
        "aria-label": props.label,
      });
      expect(onPhone[0]!.props).toMatchObject({
        placeholder: says,
        accessibilityLabel: props.label,
      });
    });

    it("offers one more at its foot", () => {
      for (const drawn of [web, phone])
        expect(words(drawn)).toEqual([MINUTES_PAGE_EDITOR_COPY.addLine]);
    });
  },
);

/** Web's typing needs a page: `bullet-box.spec.tsx` in the web app. */
describe("typing on the phone", () => {
  const written = (start: string) => {
    const onText = vi.fn();
    function Held() {
      const [value, setValue] = useState(start);
      const onChange = (next: string) => {
        setValue(next);
        onText(next);
      };
      return <PhoneBox label="In short" value={value} onChange={onChange} />;
    }
    const drawn = draw(Held, {});
    const field = (index: number) => drawn.findAllByType(TextInput)[index]!;
    return {
      onText,
      drawn,
      lines: () => drawn.findAllByType(TextInput).map((at) => at.props.value),
      type: (index: number, typed: string) =>
        act(() => field(index).props.onChangeText(typed)),
      pick: (index: number, start: number, end = start) =>
        act(() =>
          field(index).props.onSelectionChange({
            nativeEvent: { selection: { start, end } },
          }),
        ),
      enter: (index: number) => act(() => field(index).props.onSubmitEditing()),
      backspace: (index: number) =>
        act(() =>
          field(index).props.onKeyPress({ nativeEvent: { key: "Backspace" } }),
        ),
    };
  };

  it("splits the line where the caret is, over what is picked", () => {
    const box = written("Formal moves");
    box.pick(0, 6);
    box.enter(0);
    expect(box.lines()).toEqual(["Formal", " moves"]);
    expect(box.onText).toHaveBeenLastCalledWith("Formal\nmoves");
    box.pick(0, 2, 6);
    box.enter(0);
    expect(box.lines()).toEqual(["Fo", "", " moves"]);
  });

  it("keeps a new empty line on screen, though the text drops it", () => {
    const box = written("Formal moves");
    box.enter(0);
    expect(box.lines()).toEqual(["Formal moves", ""]);
    expect(box.onText).not.toHaveBeenCalled();
    box.type(1, "Crews of three");
    expect(box.onText).toHaveBeenLastCalledWith("Formal moves\nCrews of three");
  });

  it("joins a line to the one above at its start, and nowhere else", () => {
    const box = written("Formal\nmoves");
    box.pick(1, 2);
    box.backspace(1);
    expect(box.lines()).toHaveLength(2);
    box.pick(1, 0);
    box.backspace(1);
    expect(box.lines()).toEqual(["Formalmoves"]);
    box.pick(0, 0);
    box.backspace(0);
    expect(box.lines()).toEqual(["Formalmoves"]);
  });

  it("makes a pasted block a line each, its marks off", () => {
    const box = written("");
    box.type(0, "- Formal moves\n- Crews of three");
    expect(box.lines()).toEqual(["Formal moves", "Crews of three"]);
    expect(box.onText).toHaveBeenLastCalledWith("Formal moves\nCrews of three");
  });

  it("adds one line at a time from its foot", () => {
    const box = written("Formal moves");
    const add = box.drawn.findByType(Pressable);
    act(() => add.props.onPress());
    expect(box.lines()).toEqual(["Formal moves", ""]);
    act(() => box.drawn.findByType(Pressable).props.onPress());
    expect(box.lines()).toEqual(["Formal moves", ""]);
  });
});
