import { describe, expect, it } from "vitest";
import {
  RECORDING_SCREEN_WORDS,
  timedNoteLine,
  timedNotesOf,
  withTimedNote,
} from "./meeting-capture";

/**
 * Notes taken while recording (#7282) are lines of the note-taker's own
 * notes, each with its time first, so the drafter reads them unchanged.
 */
describe("timed notes", () => {
  it("writes a note as its time, then its words on one line", () => {
    const line = timedNoteLine("  Kitchen crews\nvote: 31 to 5 ", new Date(2026, 10, 29, 19, 2));
    expect(line).toMatch(/^\d{1,2}[:.]02\b.* Kitchen crews vote: 31 to 5$/);
    expect(timedNotesOf(line)).toEqual([
      { time: line.slice(0, line.indexOf(" Kitchen")), text: "Kitchen crews vote: 31 to 5" },
    ]);
  });

  it("reads only the timed lines back, in order, 12- or 24-hour", () => {
    const notes = [
      "Opened with the roll call",
      "7:02 PM Kitchen crews vote: 31 to 5",
      "19:09 Formal moves to February 20",
      "",
    ].join("\n");
    expect(timedNotesOf(notes)).toEqual([
      { time: "7:02 PM", text: "Kitchen crews vote: 31 to 5" },
      { time: "19:09", text: "Formal moves to February 20" },
    ]);
    expect(timedNotesOf(null)).toEqual([]);
  });

  it("adds a line at the end, keeping what is there", () => {
    expect(withTimedNote("", "7:02 PM A")).toBe("7:02 PM A");
    expect(withTimedNote("Roll call\n\n", "7:02 PM A")).toBe("Roll call\n7:02 PM A");
  });

  it("says who is shown the recording mark", () => {
    expect(RECORDING_SCREEN_WORDS.shownTo(50)).toBe(
      "Shown as being recorded to all 50 invited",
    );
  });
});
