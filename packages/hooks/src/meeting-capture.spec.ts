import { describe, expect, it } from "vitest";
import {
  gapNoteLine,
  noteRowsOf,
  noteText,
  timedNoteLine,
  withTimedNote,
} from "./meeting-capture";

/**
 * Notes taken while recording (#7282) are lines of the note-taker's own
 * notes, each with its time first, so the drafter reads them unchanged.
 */
describe("timed notes", () => {
  const at = new Date(2026, 10, 29, 19, 2);

  it("writes a note as its time, then its words", () => {
    expect(timedNoteLine("  Kitchen crews   vote: 31 to 5 ", at)).toBe(
      "7:02 PM Kitchen crews vote: 31 to 5",
    );
  });

  it("keeps a note as one line, however it was written", () => {
    expect(noteText("  Budget \n\n   passed 12   to 3\n")).toBe(
      "Budget passed 12 to 3",
    );
    expect(noteText(" \n ")).toBe("");
    expect(timedNoteLine("Retreat schedule\n6:30 setup crew", at)).toBe(
      "7:02 PM Retreat schedule 6:30 setup crew",
    );
  });

  // Paul, 2026-12-15: notes he had written were missing from the list. Every
  // line of the notes is on it, timed or not.
  it("reads every line back, in order, 12- or 24-hour, a line with no time too", () => {
    const notes = [
      "Opened with the roll call",
      "7:02 PM Kitchen crews vote: 31 to 5",
      "19:09 Formal moves to February 20",
      "Venue still open",
      "",
    ].join("\n");
    expect(noteRowsOf(notes)).toEqual([
      { time: null, text: "Opened with the roll call" },
      { time: "7:02 PM", text: "Kitchen crews vote: 31 to 5" },
      { time: "19:09", text: "Formal moves to February 20" },
      { time: null, text: "Venue still open" },
    ]);
    expect(noteRowsOf(null)).toEqual([]);
  });

  it("adds a line at the end, keeping what is there", () => {
    expect(withTimedNote("", "7:02 PM A")).toBe("7:02 PM A");
    expect(withTimedNote("Roll call\n\n", "7:02 PM A")).toBe(
      "Roll call\n7:02 PM A",
    );
  });
});

describe("the recorder's gap line (#8045)", () => {
  it("says when nothing was recorded, sharing one AM or PM when it can", () => {
    expect(
      gapNoteLine(
        new Date(2026, 11, 15, 16, 14),
        new Date(2026, 11, 15, 16, 16),
      ),
    ).toBe("Not recorded 4:14 to 4:16 PM");
    expect(
      gapNoteLine(
        new Date(2026, 11, 15, 11, 58),
        new Date(2026, 11, 15, 12, 1),
      ),
    ).toBe("Not recorded 11:58 AM to 12:01 PM");
  });

  it("reads back as a line with no time of its own", () => {
    const line = gapNoteLine(
      new Date(2026, 11, 15, 16, 14),
      new Date(2026, 11, 15, 16, 16),
    );
    expect(noteRowsOf(line)).toEqual([{ time: null, text: line }]);
  });
});
