import { describe, expect, it } from "vitest";
import { MEETING_NOTES_MAX_LENGTH } from "./meeting-draft";
import {
  MEETING_TRANSCRIPT_COPY,
  MEETING_TRANSCRIPT_MAX_BYTES,
  isMeetingTranscriptName,
  meetingTranscriptText,
  notesWithTranscript,
  readMeetingTranscriptFile,
} from "./meeting-transcript-file";

const file = (name: string, text: string, size: number | null = text.length) => ({
  name,
  size,
  read: async () => text,
});

describe("meetingTranscriptText", () => {
  it("drops a WebVTT header, timings and cue ids, and names the voice", () => {
    const vtt = [
      "WEBVTT",
      "Kind: captions",
      "",
      "NOTE exported by a video call",
      "",
      "1",
      "00:00:01.000 --> 00:00:04.200 align:start",
      "<v Tess Vaughn>Let's call the meeting",
      "to order.",
      "",
      "a2c4-11",
      "00:00:05.000 --> 00:00:07.000",
      "<v.loud Sam Ortiz>Seconded.</v>",
      "",
    ].join("\n");
    expect(meetingTranscriptText("call.vtt", vtt)).toBe(
      "Tess Vaughn: Let's call the meeting to order.\nSam Ortiz: Seconded.",
    );
  });

  it("drops SRT cue numbers and comma timings, joining wrapped lines", () => {
    const srt = [
      "1",
      "00:00:01,000 --> 00:00:04,000",
      "Tess: Dues are due Friday,",
      "no exceptions.",
      "",
      "2",
      "00:00:04,500 --> 00:00:06,000",
      "Sam: Got it.",
    ].join("\r\n");
    expect(meetingTranscriptText("call.srt", srt)).toBe(
      "Tess: Dues are due Friday, no exceptions.\nSam: Got it.",
    );
  });

  it("keeps plain text as it is, line endings made plain", () => {
    expect(meetingTranscriptText("notes.txt", "﻿Tess: Hi\r\n\r\nSam: Hello\r\n")).toBe(
      "Tess: Hi\n\nSam: Hello",
    );
  });

  it("decodes the character references WebVTT escapes cue text with", () => {
    const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v Smith &amp; Co>Q&amp;A after dues &lt;$50&gt;&#33; &bogus;\n";
    expect(meetingTranscriptText("call.vtt", vtt)).toBe(
      "Smith & Co: Q&A after dues <$50>! &bogus;",
    );
  });

  it("reads a .txt holding captions as captions", () => {
    const txt = "00:00:01.000 --> 00:00:02.000\nHello there\n";
    expect(meetingTranscriptText("export.txt", txt)).toBe("Hello there");
  });
});

describe("readMeetingTranscriptFile", () => {
  it("takes the kinds video calls export, in any case", () => {
    expect(MEETING_TRANSCRIPT_COPY.wrongType).toContain(".md");
    for (const name of ["a.txt", "a.VTT", "a.srt", "a.md"]) {
      expect(isMeetingTranscriptName(name)).toBe(true);
    }
    for (const name of ["a.docx", "a.pdf", "a.m4a", "vtt"]) {
      expect(isMeetingTranscriptName(name)).toBe(false);
    }
  });

  it("refuses another kind without reading it", async () => {
    let read = false;
    const result = await readMeetingTranscriptFile({
      name: "minutes.docx",
      size: 10,
      read: async () => {
        read = true;
        return "x";
      },
    });
    expect(result).toEqual({ ok: false, problem: MEETING_TRANSCRIPT_COPY.wrongType });
    expect(read).toBe(false);
  });

  it("refuses an empty file, and one with only a header", async () => {
    expect(await readMeetingTranscriptFile(file("a.txt", "  \n"))).toEqual({
      ok: false,
      problem: MEETING_TRANSCRIPT_COPY.empty,
    });
    expect(await readMeetingTranscriptFile(file("a.vtt", "WEBVTT\n\n"))).toEqual({
      ok: false,
      problem: MEETING_TRANSCRIPT_COPY.empty,
    });
  });

  it("refuses a file too heavy to read, and words past the notes' limit", async () => {
    expect(
      await readMeetingTranscriptFile(file("a.txt", "x", MEETING_TRANSCRIPT_MAX_BYTES + 1)),
    ).toEqual({ ok: false, problem: MEETING_TRANSCRIPT_COPY.tooBig });
    const long = "a".repeat(MEETING_NOTES_MAX_LENGTH + 1);
    expect(await readMeetingTranscriptFile(file("a.txt", long))).toEqual({
      ok: false,
      problem: MEETING_TRANSCRIPT_COPY.tooLong(MEETING_NOTES_MAX_LENGTH, long.length),
    });
  });

  it("says so when the file can't be read", async () => {
    expect(
      await readMeetingTranscriptFile({
        name: "a.txt",
        size: null,
        read: () => Promise.reject(new Error("gone")),
      }),
    ).toEqual({ ok: false, problem: MEETING_TRANSCRIPT_COPY.unreadable });
  });

  it("answers the cleaned words", async () => {
    expect(
      await readMeetingTranscriptFile(file("a.srt", "1\n00:00:01,000 --> 00:00:02,000\nHi\n")),
    ).toEqual({ ok: true, text: "Hi" });
  });
});

describe("notesWithTranscript", () => {
  it("puts the transcript under the notes after a blank line", () => {
    expect(notesWithTranscript("Dues talk\n", "Tess: Hi")).toBe("Dues talk\n\nTess: Hi");
  });
  it("is the transcript alone when there are no notes", () => {
    expect(notesWithTranscript("  ", "Tess: Hi")).toBe("Tess: Hi");
  });
});
