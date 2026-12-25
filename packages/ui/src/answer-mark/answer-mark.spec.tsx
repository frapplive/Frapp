import { color, opacity } from "@repo/theme/tokens";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
} from "../../testing/parts";
import { answerMarkLook } from "./answer-mark.look";
import { AnswerMark as PhoneMark } from "./answer-mark.phone";
import { answerMarkStates } from "./answer-mark.states";
import { AnswerMark as WebMark } from "./answer-mark.web";

const PARTS = ["round", "glyph", "line"];

describe.each(Object.entries(answerMarkStates))("%s", (_, props) => {
  it("draws its parts, and the same mark, on both", () => {
    const onWeb = draw(WebMark, props);
    const onPhone = draw(PhoneMark, props);
    expect(partsOnWeb(answerMarkLook, onWeb)).toEqual(PARTS);
    expect(partsOnPhone(answerMarkLook, onPhone)).toEqual(PARTS);
    const mark = (root: typeof onWeb) => {
      const { d, strokeWidth } = root.findAll(({ props: { d } }) => !!d)[0]!
        .props;
      return { d, strokeWidth };
    };
    expect(mark(onPhone)).toEqual(mark(onWeb));
  });
});

describe("an answer that was given", () => {
  const round = (state: string) =>
    styleOnPhone(
      answerMarkLook,
      draw(PhoneMark, answerMarkStates[state]!),
      "round",
    );

  it("fills in its own colour, and fades with the rest on a closed card", () => {
    expect(round("yes, not given").backgroundColor).toBe(color.fillControl);
    expect(round("yes, given").backgroundColor).toBe(color.okHeld);
    expect(round("if needed, given").backgroundColor).toBe(color.warnHeld);
    expect(round("no, given").backgroundColor).toBe(color.plainHeld);
    expect(round("yes, given").opacity).toBeUndefined();
    expect(round("yes, given, on a closed card")).toMatchObject({
      backgroundColor: color.okHeld,
      opacity: opacity.disabled,
    });
  });
});
