import { describe, expect, it } from "vitest";
import {
  RECORDING_SCREEN_WORDS,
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

  it("keeps a note's own lines, tidied, and drops the blank ones", () => {
    expect(noteText("  Budget \n\n   passed 12   to 3\n")).toBe(
      "Budget\npassed 12 to 3",
    );
    expect(noteText(" \n ")).toBe("");
    const line = timedNoteLine("Budget\npassed 12 to 3", at);
    expect(line).toBe("7:02 PM Budget\npassed 12 to 3");
    expect(noteRowsOf(line)).toEqual([
      { time: "7:02 PM", text: "Budget\npassed 12 to 3" },
    ]);
  });

  // Paul, 2026-12-15: notes he had written were missing from the list. Every
  // line of the notes is on it, timed or not.
  it("reads every line back, in order: a time starts a note, 12- or 24-hour", () => {
    const notes = [
      "Opened with the roll call",
      "Quorum met",
      "7:02 PM Kitchen crews vote: 31 to 5",
      "19:09 Formal moves to February 20",
      "Venue still open",
      "",
    ].join("\n");
    expect(noteRowsOf(notes)).toEqual([
      { time: null, text: "Opened with the roll call\nQuorum met" },
      { time: "7:02 PM", text: "Kitchen crews vote: 31 to 5" },
      { time: "19:09", text: "Formal moves to February 20\nVenue still open" },
    ]);
    expect(noteRowsOf(null)).toEqual([]);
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
