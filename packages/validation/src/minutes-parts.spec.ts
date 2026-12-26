import { describe, expect, it } from "vitest";
import { transcriptTurns } from "./meeting-recording";
import {
  MINUTES_PAGE_COPY,
  isMinutesPart,
  isNumberedSpeaker,
  minutesVoteOutcome,
  minutesVoteRead,
  transcriptFind,
  transcriptVoiceCount,
} from "./minutes-parts";

const turns = transcriptTurns(
  [
    "Speaker 1: Next is kitchen crews. Do you want to take it?",
    "Speaker 2: Two people can't finish a night before quiet hours.",
    "Speaker 4: Does that mean more nights for each of us?",
    "speaker 2: Three or four a semester, up from two or three.",
    "That passes, thirty-one to five.",
  ].join("\n"),
);

describe("minutesVoteOutcome", () => {
  it("words a vote the way R7Notes draws it", () => {
    expect(minutesVoteOutcome({ for: 31, against: 5, abstain: 0 })).toBe(
      "Passed 31 to 5",
    );
    expect(minutesVoteOutcome({ for: 40, against: 0, abstain: 0 })).toBe(
      "Passed, nobody against",
    );
    expect(minutesVoteOutcome({ for: 28, against: 8, abstain: 2 })).toBe(
      "Passed 28 to 8, 2 abstaining",
    );
  });

  it("never calls a tie or a loss passed", () => {
    expect(minutesVoteOutcome({ for: 10, against: 10, abstain: 0 })).toBe(
      "Didn't pass, 10 to 10",
    );
    expect(minutesVoteOutcome({ for: 12, against: 20, abstain: 1 })).toBe(
      "Didn't pass, 12 to 20, 1 abstaining",
    );
  });

  it("says nothing when no count was recorded", () => {
    expect(minutesVoteOutcome(null)).toBe("");
    expect(minutesVoteOutcome({ for: 0, against: 0, abstain: 0 })).toBe("");
  });
});

describe("minutesVoteRead", () => {
  it("is what a vote came to, and how much of it was for", () => {
    expect(minutesVoteRead({ for: 15, against: 5, abstain: 3 })).toEqual({
      outcome: "passed",
      words: "Passed 15 to 5, 3 abstaining",
      share: 0.75,
    });
    expect(minutesVoteRead({ for: 10, against: 10, abstain: 0 })).toMatchObject(
      { outcome: "failed", share: 0.5 },
    );
  });

  it("has no share when everyone abstained, and is nothing with no count", () => {
    expect(minutesVoteRead({ for: 0, against: 0, abstain: 4 })?.share).toBe(
      null,
    );
    expect(minutesVoteRead({ for: 0, against: 0, abstain: 0 })).toBeNull();
    expect(minutesVoteRead(null)).toBeNull();
  });
});

describe("parts", () => {
  it("opens the long text sections, the transcript, Tasks, the agenda and People", () => {
    expect(isMinutesPart("tasks")).toBe(true);
    expect(isMinutesPart("agenda")).toBe(true);
    expect(isMinutesPart("people")).toBe(true);
    expect(isMinutesPart("announcements")).toBe(true);
    expect(isMinutesPart("discussion_log")).toBe(true);
    expect(isMinutesPart("officer_reports")).toBe(true);
    expect(isMinutesPart("transcript")).toBe(true);
  });

  it("refuses what stands on the page itself, and anything else", () => {
    expect(isMinutesPart("tldr")).toBe(false);
    expect(isMinutesPart("summary")).toBe(false);
    expect(isMinutesPart("decisions")).toBe(false);
    expect(isMinutesPart("../x")).toBe(false);
    expect(isMinutesPart(undefined)).toBe(false);
    expect(isMinutesPart("tabled")).toBe(false);
  });
});

describe("transcriptFind", () => {
  it("gives every turn, whole, with no query", () => {
    const found = transcriptFind(turns, "  ");
    expect(found).toHaveLength(turns.length);
    expect(found[0]?.pieces).toEqual([
      { text: "Next is kitchen crews. Do you want to take it?", found: false },
    ]);
  });

  it("keeps only the turns that say it, marking the words found", () => {
    const found = transcriptFind(turns, "KITCHEN   crews");
    expect(found.map((turn) => turn.index)).toEqual([0]);
    expect(found[0]?.pieces).toEqual([
      { text: "Next is ", found: false },
      { text: "kitchen crews", found: true },
      { text: ". Do you want to take it?", found: false },
    ]);
  });

  it("finds a speaker's turns by their name", () => {
    expect(transcriptFind(turns, "speaker 4").map((t) => t.index)).toEqual([2]);
  });

  it("treats what is typed as words, never a pattern", () => {
    expect(transcriptFind(turns, "(.*)")).toEqual([]);
    expect(transcriptFind(turns, "thirty-one").map((t) => t.index)).toEqual([
      4,
    ]);
  });

  it("finds nothing, and the empty line says what was searched", () => {
    expect(transcriptFind(turns, "parking")).toEqual([]);
    expect(MINUTES_PAGE_COPY.transcript.noMatch(" parking ")).toBe(
      "No lines say “parking”",
    );
  });
});

describe("voices", () => {
  it("counts each speaker once, whatever its case", () => {
    expect(transcriptVoiceCount(turns)).toBe(3);
    expect(MINUTES_PAGE_COPY.transcript.voices(1)).toBe("1 voice");
  });

  it("tells a numbered voice from a named one", () => {
    expect(isNumberedSpeaker("Speaker 4")).toBe(true);
    expect(isNumberedSpeaker("speaker 12 ")).toBe(true);
    expect(isNumberedSpeaker("Elias Brandt")).toBe(false);
    expect(isNumberedSpeaker(null)).toBe(false);
  });
});

describe("the line they end with", () => {
  it("names who wrote them, and says a draft is one", () => {
    expect(MINUTES_PAGE_COPY.writtenBy("Elias Brandt")).toBe(
      "Written by Elias Brandt.",
    );
    expect(MINUTES_PAGE_COPY.draftBy("Elias Brandt")).toBe(
      "Draft, written by Elias Brandt.",
    );
  });
});

describe("the find, turn after turn", () => {
  it("marks every kept turn, whatever a speaker match left behind", () => {
    const found = transcriptFind(
      transcriptTurns("Two: two people\nSpeaker 1: two nights"),
      "two",
    );
    expect(found.map((turn) => turn.pieces[0])).toEqual([
      { text: "two", found: true },
      { text: "two", found: true },
    ]);
  });
});
