import { paper } from "@repo/theme/paper";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { noteLook } from "./note.look";
import type { NoteProps } from "./note.model";
import { Note as PhoneNote } from "./note.phone";
import { noteStates } from "./note.states";
import { Note as WebNote } from "./note.web";

describe.each(Object.entries(noteStates))("%s", (_, { props, draws }) => {
  it("draws its parts on web", () => {
    expect(partsOnWeb(noteLook, draw(WebNote, props))).toEqual(draws);
  });

  it("draws its parts on the phone", () => {
    expect(partsOnPhone(noteLook, draw(PhoneNote, props))).toEqual(draws);
  });

  it("says the same words on both", () => {
    expect(words(draw(PhoneNote, props))).toEqual(words(draw(WebNote, props)));
  });
});

describe("what a note looks like", () => {
  const TASK = noteStates["a task due today, on its own"]!.props;
  const seen = (props: Partial<NoteProps>, part: string) =>
    styleOnPhone(noteLook, draw(PhoneNote, { ...TASK, ...props }), part);

  it("is yellow for a task, white for what somebody asks", () => {
    expect(seen({}, "frame").backgroundColor).toBe(paper.yellow);
    expect(seen({ box: undefined, lead: "?" }, "frame").backgroundColor).toBe(
      paper.sheet,
    );
  });

  it("is peach once it is late, and says so in rust", () => {
    expect(seen({ late: true }, "frame").backgroundColor).toBe(paper.peach);
    expect(seen({ late: true }, "line").color).toBe(paper.inkRust);
  });

  it("stands square beside another, and is a strip on its own", () => {
    expect(seen({}, "frame").flexDirection).toBe("row");
    expect(seen({ size: "square" }, "frame").flexDirection).toBe("column");
    expect(seen({ size: "square" }, "frame").minHeight).toBeGreaterThan(
      seen({}, "frame").minHeight as number,
    );
  });

  it("fades its words once it is ticked", () => {
    expect(seen({ box: "done" }, "words").opacity).toBeLessThan(1);
  });

  it("fades its button while it can't be taken", () => {
    const { props } =
      noteStates["one beside another, that can't be taken right now"]!;
    const button = (held: boolean) =>
      seen({ ...props, box: undefined, held }, "take");
    expect(button(true).opacity).toBeLessThan(1);
    expect(button(false).opacity).toBeUndefined();
  });
});
