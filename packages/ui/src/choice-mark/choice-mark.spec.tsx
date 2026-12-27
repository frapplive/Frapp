import { color, opacity, radius } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  drawnAlike,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { glyphLook } from "../glyph/glyph.look";
import { choiceMarkLook } from "./choice-mark.look";
import { ChoiceMark as PhoneMark } from "./choice-mark.phone";
import { choiceMarkStates } from "./choice-mark.states";
import { ChoiceMark as WebMark } from "./choice-mark.web";

describe.each(Object.entries(choiceMarkStates))("%s", (_, state) => {
  it("is one frame, ticked once it is picked, on both", () => {
    const tick = state.ticked ? ["frame", "pen"] : [];
    const web = draw(WebMark, state.props);
    const phone = draw(PhoneMark, state.props);
    expect(partsOnWeb(choiceMarkLook, web)).toEqual(["frame"]);
    expect(partsOnPhone(choiceMarkLook, phone)).toEqual(["frame"]);
    const { onWeb, onPhone } = drawnAlike(choiceMarkLook, web, phone);
    expect(onWeb).toEqual(onPhone);
    expect(partsOnWeb(glyphLook, web)).toEqual(tick);
    expect(partsOnPhone(glyphLook, phone)).toEqual(tick);
  });
});

it("tells one from any by its shape, and a picked one by its fill", () => {
  const styleOf = (name: string) =>
    styleOnPhone(
      choiceMarkLook,
      draw(PhoneMark, choiceMarkStates[name]!.props),
      "frame",
    );
  expect(styleOf("one of several, not picked")).toMatchObject({
    borderRadius: radius.full,
    borderColor: color.controlMark,
    borderWidth: 2,
  });
  expect(styleOf("any of several, picked")).toMatchObject({
    borderRadius: radius.mark,
    backgroundColor: color.mainButton,
  });
  expect(styleOf("a task still open past its time")).toMatchObject({
    borderColor: color.bad,
  });
  expect(styleOf("picked, and it can't be changed").opacity).toBe(
    opacity.disabled,
  );
});
