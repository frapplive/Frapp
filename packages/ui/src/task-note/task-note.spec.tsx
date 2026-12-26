import { createElement, type ReactNode } from "react";
import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { paper } from "@repo/theme/paper";
import { opacity } from "@repo/theme/phone";
import { describe, expect, it } from "vitest";
import {
  draw,
  partsOnPhone,
  partsOnWeb,
  styleOnPhone,
  words,
} from "../../testing/parts";
import { taskNoteLook } from "./task-note.look";
import {
  NoteStep as PhoneStep,
  TaskNote as PhoneNote,
} from "./task-note.phone";
import { noteStepStates, taskNoteStates } from "./task-note.states";
import { NoteStep as WebStep, TaskNote as WebNote } from "./task-note.web";

describe.each(Object.entries(taskNoteStates))("%s", (_, { props, draws }) => {
  it("draws its parts and its words the same on both", () => {
    const phone = draw(PhoneNote, props);
    const web = draw(WebNote, props);
    expect(partsOnWeb(taskNoteLook, web)).toEqual(draws);
    expect(partsOnPhone(taskNoteLook, phone)).toEqual(draws);
    expect(words(phone).sort()).toEqual(words(web).sort());
  });
});

describe.each(Object.entries(noteStepStates))("%s", (_, { props, draws }) => {
  it("draws its parts and its words the same on both", () => {
    const phone = draw(PhoneStep, props);
    const web = draw(WebStep, props);
    expect(partsOnWeb(taskNoteLook, web)).toEqual(draws);
    expect(partsOnPhone(taskNoteLook, phone)).toEqual(draws);
    expect(words(phone)).toEqual([props.words]);
    expect(words(web)).toEqual([props.words]);
  });
});

const LATE = taskNoteStates["one of yours that is late"]!.props;

it("is peach once it is late, and its day in rust when that is pressing", () => {
  const seen = (props: Partial<typeof LATE>, part: "frame" | "due") =>
    styleOnPhone(
      taskNoteLook,
      draw(PhoneNote, { ...LATE, late: false, urgent: false, ...props }),
      part,
    );
  expect(seen({ late: true }, "frame").backgroundColor).toBe(paper.peach);
  expect(seen({}, "frame").backgroundColor).toBe(paper.sheet);
  expect(seen({ urgent: true }, "due").color).toBe(paper.inkRust);
  expect(seen({}, "due").color).toBe(paper.ink);
});

it("strikes a step that is done, and only that", () => {
  const line = (step: "open" | "done") =>
    styleOnPhone(
      taskNoteLook,
      draw(PhoneStep, { step, words: "Load the van" }),
      "stepWords",
    ).textDecorationLine;
  expect(line("done")).toBe("line-through");
  expect(line("open")).toBeUndefined();
});

it("has a faint box on a step that isn't theirs to tick", () => {
  const box = (held: boolean) =>
    styleOnPhone(
      taskNoteLook,
      draw(PhoneStep, { step: "open", held, words: "Load the van" }),
      "lead",
    ).opacity;
  expect(box(true)).toBe(opacity.disabled);
  expect(box(false)).toBeUndefined();
});

it("puts the press that takes a step off around its cross alone", () => {
  const props = {
    step: "open",
    words: "Load the van",
    remove: (it: ReactNode) => createElement("nav", {}, it),
  } as const;
  for (const drawn of [draw(PhoneStep, props), draw(WebStep, props)]) {
    expect(words(drawn.findByType("nav" as never))).toEqual([]);
  }
});

it("reads on either paper", () => {
  for (const ink of [paper.ink, paper.inkMuted, paper.inkRust])
    for (const sheet of [
      ...[paper.sheet, paper.sheetEnd],
      ...[paper.peach, paper.peachEnd],
    ])
      expect(
        contrastRatio(parseHex(ink)!, parseHex(sheet)!),
      ).toBeGreaterThanOrEqual(AA_NORMAL);
});
