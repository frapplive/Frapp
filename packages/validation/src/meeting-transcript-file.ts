import { MEETING_NOTES_MAX_LENGTH } from "./meeting-draft";

/**
 * Upload a meeting transcript (#8045 step 5; Paul, 2026-12-15: "options are
 * either, record with the add your own notes option underneath, or own notes
 * only, or upload a meeting transcript"): a transcript the person already
 * has, such as the one a video call exports, read on the device and handed
 * to the drafter as the officer's notes. No endpoint of its own. A long one
 * reads as a pasted transcript (`notesLookLikeTranscript`: past 3,000
 * characters, since the timings are dropped), folded into its card, and the
 * draft says "Drafted from your transcript"; a short one drafts as notes.
 *
 * Zoom, Teams and Meet export `.vtt` (WebVTT) or `.txt`; other tools give
 * `.srt` or `.md`. Word and PDF are not read: their text needs a parser this
 * check doesn't carry.
 */
export const MEETING_TRANSCRIPT_EXTENSIONS = [".txt", ".vtt", ".srt", ".md"] as const;

/**
 * The types the pickers ask for: the phone's picker by these, the web's
 * `accept` by these and the endings. The name's ending is checked after.
 */
export const MEETING_TRANSCRIPT_MIME_TYPES = [
  "text/plain",
  "text/vtt",
  "text/markdown",
  "text/x-markdown",
  "application/x-subrip",
  "text/srt",
  // Android names a `.vtt` or `.srt` it doesn't know as bytes.
  "application/octet-stream",
] as const;

/** The web file picker's `accept`: every ending and every type. */
export const MEETING_TRANSCRIPT_ACCEPT = [
  ...MEETING_TRANSCRIPT_EXTENSIONS,
  ...MEETING_TRANSCRIPT_MIME_TYPES,
].join(",");

/**
 * The most a file may weigh before it is read at all: four times the notes'
 * limit, since cue timings and numbers are dropped from a caption file.
 */
export const MEETING_TRANSCRIPT_MAX_BYTES = MEETING_NOTES_MAX_LENGTH * 4;

export const MEETING_TRANSCRIPT_COPY = {
  wrongType: "Use a .txt, .vtt, .srt or .md file",
  empty: "That file has no words in it",
  tooBig: "That file is too big to be a transcript",
  unreadable: "Couldn't read that file",
  tooLong: (max: number, length: number) =>
    `A transcript can be up to ${max.toLocaleString("en-US")} characters, and this one is ${length.toLocaleString("en-US")}.`,
  /** Toast once the transcript is in and drafting has begun. */
  sent: "Transcript added. Drafting the minutes.",
} as const;

export type MeetingTranscriptFile =
  | { ok: true; text: string }
  | { ok: false; problem: string };

/** Whether a file's name ends in a kind this reads. */
export function isMeetingTranscriptName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return MEETING_TRANSCRIPT_EXTENSIONS.some((ending) => lower.endsWith(ending));
}

/** `00:01:02.500 --> 00:01:05.000` (VTT) or `00:01:02,500 --> …` (SRT), with any cue settings after. */
const CUE_TIMING =
  /^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(?:\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}.*$/u;
const CUE_NUMBER = /^\s*\d+\s*$/u;
/** VTT blocks that carry no speech. */
const VTT_BLOCK = /^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/u;
/** `<v Tess Vaughn>Hello` → `Tess Vaughn: Hello`. */
const VOICE_TAG = /^<v(?:\.[^\s>]+)*\s+([^>]+)>/u;
const TAG = /<[^>]+>/gu;
/** The character references WebVTT escapes cue text with, and the common named ones. */
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  lrm: "",
  rlm: "",
};
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/giu;

/** `Q&amp;A &lt;$50&gt;` → `Q&A <$50>`; an unknown name is left as written. */
function decodeEntities(text: string): string {
  return text.replace(ENTITY, (whole, dec?: string, hex?: string, name?: string) => {
    if (dec || hex) {
      const code = dec ? Number(dec) : Number.parseInt(hex!, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    const known = NAMED[name!.toLowerCase()];
    return known === undefined ? whole : known;
  });
}

/**
 * A caption file's speech, one cue a line: the header, cue numbers, timings
 * and styling are dropped, a cue's wrapped lines are joined, and a WebVTT
 * voice tag becomes "Name: ". Plain text and Markdown come back as they are,
 * line endings made plain.
 */
export function meetingTranscriptText(name: string, raw: string): string {
  const text = raw.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
  const lower = name.trim().toLowerCase();
  const captions =
    lower.endsWith(".vtt") ||
    lower.endsWith(".srt") ||
    /^WEBVTT/u.test(text) ||
    text.split("\n").some((line) => CUE_TIMING.test(line));
  if (!captions) return text.trim();

  const cues: string[] = [];
  for (const block of text.split(/\n\s*\n/u)) {
    const lines = block.split("\n").filter((line) => line.trim() !== "");
    if (lines.length === 0) continue;
    if (VTT_BLOCK.test(lines[0]!)) continue;
    const timing = lines.findIndex((line) => CUE_TIMING.test(line));
    // Lines before the timing are the cue's number or id; a block with no
    // timing is kept whole (a stray paragraph is still speech).
    const speech = (timing === -1 ? lines : lines.slice(timing + 1))
      .filter((line) => !CUE_TIMING.test(line))
      .map((line) => {
        const voice = VOICE_TAG.exec(line);
        const said = decodeEntities(line.replace(TAG, "")).trim();
        return voice ? `${decodeEntities(voice[1]!).trim()}: ${said}` : said;
      })
      .filter((line) => line && !(timing === -1 && CUE_NUMBER.test(line)));
    if (speech.length > 0) cues.push(speech.join(" "));
  }
  // Two cues in a row from the same speaker stay two lines: the drafter
  // reads either way, and joining them would guess at the speaker.
  return cues.join("\n").trim();
}

/**
 * Check and clean a chosen file: its kind by name, its weight before
 * reading, then its words after. `read` is how each app reads the file's
 * text (a `File`'s `text()` on web, the file system on the phone), called
 * only once the name and size pass.
 */
export async function readMeetingTranscriptFile(file: {
  name: string;
  size: number | null;
  read: () => Promise<string>;
}): Promise<MeetingTranscriptFile> {
  if (!isMeetingTranscriptName(file.name)) {
    return { ok: false, problem: MEETING_TRANSCRIPT_COPY.wrongType };
  }
  if (file.size !== null && file.size > MEETING_TRANSCRIPT_MAX_BYTES) {
    return { ok: false, problem: MEETING_TRANSCRIPT_COPY.tooBig };
  }
  let raw: string;
  try {
    raw = await file.read();
  } catch {
    return { ok: false, problem: MEETING_TRANSCRIPT_COPY.unreadable };
  }
  const text = meetingTranscriptText(file.name, raw);
  if (!text) return { ok: false, problem: MEETING_TRANSCRIPT_COPY.empty };
  if (text.length > MEETING_NOTES_MAX_LENGTH) {
    return {
      ok: false,
      problem: MEETING_TRANSCRIPT_COPY.tooLong(MEETING_NOTES_MAX_LENGTH, text.length),
    };
  }
  return { ok: true, text };
}

/**
 * The notes with a transcript under them, after a blank line: what the
 * officer already wrote stays first and nothing is lost.
 */
export function notesWithTranscript(notes: string, transcript: string): string {
  const before = notes.trimEnd();
  return before ? `${before}\n\n${transcript}` : transcript;
}
