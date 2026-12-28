/**
 * A meeting's uploaded recording (`spec/behavior/meetings.md` § Uploading a
 * recording, #712). One source for what a recording may be, where it stands,
 * the words each state shows and the notice the upload step carries, read by
 * the API, the web upload step and, later, mobile.
 */

/**
 * The largest recording Frapp takes. Two hours from a phone's voice recorder
 * is about 60 MB at the rate iPhones record and about 115 MB at the rate most
 * Android recorders do, so 200 MB covers both with room to spare. The
 * `meeting-audio` bucket's `file_size_limit` mirrors it
 * (`supabase/migrations/20261112210000_meeting_recordings.sql`).
 */
export const MAX_MEETING_RECORDING_BYTES = 200 * 1024 * 1024;
export const MAX_MEETING_RECORDING_LABEL = "200 MB";

/** The longest recording Frapp takes, and the shortest worth transcribing. */
export const MAX_MEETING_RECORDING_SECONDS = 2 * 60 * 60;
export const MIN_MEETING_RECORDING_SECONDS = 10;
export const MAX_MEETING_RECORDING_LENGTH_LABEL = "2 hours";

/**
 * What a phone's recorder, or an export from one, produces. The browser's
 * name for a type varies (Safari says `audio/x-m4a` for the file Chrome calls
 * `audio/mp4`), so several names per format are listed, and the extension
 * decides when the browser names no type at all.
 *
 * The `meeting-audio` bucket's `allowed_mime_types` is `MEETING_RECORDING_MIME_TYPES`.
 */
const RECORDING_FORMATS = [
  { extension: "m4a", types: ["audio/mp4", "audio/x-m4a", "audio/m4a"] },
  { extension: "mp4", types: ["audio/mp4"] },
  { extension: "mp3", types: ["audio/mpeg", "audio/mp3"] },
  { extension: "wav", types: ["audio/wav", "audio/x-wav", "audio/wave"] },
  { extension: "aac", types: ["audio/aac"] },
  { extension: "ogg", types: ["audio/ogg"] },
  { extension: "opus", types: ["audio/ogg", "audio/opus"] },
  { extension: "webm", types: ["audio/webm"] },
  { extension: "flac", types: ["audio/flac", "audio/x-flac"] },
] as const;

export const MEETING_RECORDING_MIME_TYPES: readonly string[] = [
  ...new Set(RECORDING_FORMATS.flatMap((format) => [...format.types])),
];

export const MEETING_RECORDING_FORMATS_LABEL =
  "M4A, MP3, WAV, AAC, OGG or FLAC";

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
}

/**
 * The type a recording is stored under, or null when it is not a format
 * Frapp takes. The declared type wins when it is on the list. A browser that
 * names no type, or a generic one, is read by the file's extension.
 */
export function meetingRecordingMimeType(
  fileName: string,
  declaredType: string | null | undefined,
): string | null {
  const declared = ((declaredType ?? "").split(";")[0] ?? "")
    .trim()
    .toLowerCase();
  if (MEETING_RECORDING_MIME_TYPES.includes(declared)) return declared;
  if (declared !== "" && declared !== "application/octet-stream") {
    // A video, a document: named, and not audio Frapp takes.
    if (!declared.startsWith("audio/")) return null;
  }
  const format = RECORDING_FORMATS.find(
    (candidate) => candidate.extension === extensionOf(fileName),
  );
  return format ? format.types[0] : null;
}

/** The extension a recording is stored under, from its type. */
export function meetingRecordingExtension(mimeType: string): string {
  return (
    RECORDING_FORMATS.find((format) =>
      (format.types as readonly string[]).includes(mimeType),
    )?.extension ?? "bin"
  );
}

/** Where a meeting's recording stands, as the editor reads it. */
export const MEETING_RECORDING_STATUSES = [
  /** No recording was uploaded, or it was removed. */
  "none",
  /** The upload was started and has not finished. */
  "uploading",
  /** Uploaded; the transcript is being written. */
  "transcribing",
  /**
   * The transcript is written. The audio is kept for playback until the
   * minutes are posted (Paul, 2026-11-17).
   */
  "ready",
  "failed",
] as const;
export type MeetingRecordingStatus =
  (typeof MEETING_RECORDING_STATUSES)[number];

export const MEETING_RECORDING_FAILURES = [
  /** The president has not turned meeting notes on. */
  "chapter_off",
  /** The officer has not turned Frapp Intelligence on. */
  "consent_required",
  /** The chapter's, the member's or the platform's AI limit was reached. */
  "spend_limit",
  /** AI is off on this server, or no transcription provider is set up. */
  "unavailable",
  /** The officer can no longer edit these minutes. */
  "not_permitted",
  /** The upload never finished. */
  "upload_incomplete",
  /** The file is not audio the provider could read. */
  "unreadable",
  /** Longer than the provider, or Frapp, takes. */
  "too_long",
  /** The provider heard no speech. */
  "no_speech",
  /** Anything else: a provider outage, a time-out. */
  "failed",
] as const;
export type MeetingRecordingFailure =
  (typeof MEETING_RECORDING_FAILURES)[number];

/**
 * Each failure in plain words (no codes on screen). In every
 * case the audio is already deleted, so each line says what to do next.
 */
export const MEETING_RECORDING_FAILURE_COPY: Readonly<
  Record<MeetingRecordingFailure, string>
> = {
  chapter_off:
    "Meeting notes are off for your chapter. The recording was deleted. You can type your notes instead.",
  consent_required: "Turn on Frapp Intelligence to transcribe the recording.",
  spend_limit:
    "The AI limit was reached before the recording was written out. The recording was deleted. You can type your notes instead.",
  unavailable:
    "Transcribing isn't available right now. The recording was deleted. You can type your notes instead.",
  not_permitted: "You can no longer edit these minutes.",
  upload_incomplete:
    "The upload didn't finish, so nothing was transcribed. Upload the recording again.",
  unreadable:
    "That file couldn't be read as audio. Export the recording again from your phone and upload it.",
  too_long: `That recording is longer than ${MAX_MEETING_RECORDING_LENGTH_LABEL}. Split it in two and upload each part.`,
  no_speech:
    "No speech could be heard in that recording. Check that it is the right file.",
  failed:
    "The transcript didn't come through, and the recording was deleted. Upload it again to retry.",
};

/**
 * Why a recording wasn't taken, said by the device that made it and still has
 * it (#8890). So none of these says it was deleted, as the lines above do.
 */
export const MEETING_RECORDING_REFUSAL_COPY = {
  /** The chapter's, the member's or the platform's: true of all three. */
  limit: "The AI limit is reached, so the recording wasn't written out.",
  unavailable:
    "Transcribing isn't available right now, so the recording wasn't written out.",
  chapterOff:
    "Meeting notes are off for your chapter, so the recording wasn't written out.",
  /** The server had already given up on it. */
  ended: "The recording wasn't written out. Try again.",
} as const;

export function isMeetingRecordingFailure(
  value: unknown,
): value is MeetingRecordingFailure {
  return (
    typeof value === "string" &&
    (MEETING_RECORDING_FAILURES as readonly string[]).includes(value)
  );
}

/**
 * The upload step's notice (`spec/behavior/meetings.md` § Recording notice).
 * Working copy: the wording, and whether a chapter in a state that requires
 * everyone's agreement needs more than this, is Paul's and counsel's
 * (#3297). The script is the spec's own example.
 */
export const MEETING_RECORDING_NOTICE = {
  heading: "Before you upload",
  rule: "A meeting is recorded only after the room has been told, and anyone present may object.",
  script:
    "This meeting is being recorded and transcribed by Frapp. Tell the secretary if you object.",
  scriptLabel: "What should have been read out before recording started",
  confirmLabel:
    "Everyone in the room was told this meeting was being recorded, and nobody objected.",
  whatHappens:
    "The recording goes to an AI provider to be written out as text. The audio is kept for the secretary to play back until the minutes are posted, then deleted, and Frapp tells the members who were at the meeting that it was uploaded.",
  standards:
    "Never upload a Standards hearing. Those minutes are written by hand.",
  unconfirmed:
    "Confirm that the room was told before the recording started. If it wasn't, don't upload it.",
} as const;

/** What the members who were at the meeting are told, once per meeting. */
export const MEETING_RECORDING_NOTIFICATION = {
  title: "Meeting recording uploaded",
  body: (eventName: string) =>
    `A recording of ${eventName} was uploaded to write the minutes. It is deleted once the minutes are posted. Tell the secretary if you object.`,
} as const;

/** One stretch of speech, as a transcription provider returns it. */
export interface TranscriptUtterance {
  /** The provider's label for whoever spoke, or null when it gave none. */
  speaker: string | null;
  text: string;
}

/**
 * A transcript as the notes box holds it: one line per stretch of speech,
 * opened by "Speaker 1", "Speaker 2" in the order each voice is first heard.
 * The labels belong to this one recording (`meetings.md` § Voices): they are
 * numbered here from whatever the provider called them, so nothing about a
 * voice carries from one meeting to the next. Consecutive stretches by the
 * same speaker are one line.
 */
export function formatMeetingTranscript(
  utterances: readonly TranscriptUtterance[],
): { text: string; speakerCount: number } {
  const numbers = new Map<string, number>();
  const lines: { speaker: string | null; text: string }[] = [];
  for (const utterance of utterances) {
    const text = utterance.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const speaker = utterance.speaker?.trim() || null;
    if (speaker && !numbers.has(speaker))
      numbers.set(speaker, numbers.size + 1);
    const last = lines.at(-1);
    if (last && last.speaker === speaker) last.text = `${last.text} ${text}`;
    else lines.push({ speaker, text });
  }
  return {
    text: lines
      .map((line) =>
        line.speaker
          ? `Speaker ${numbers.get(line.speaker)}: ${line.text}`
          : line.text,
      )
      .join("\n"),
    speakerCount: numbers.size,
  };
}

/** "1 hour 12 minutes", "48 minutes", "Less than a minute". Never abbreviated. */
export function meetingRecordingLengthLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "Less than a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourPart = hours === 0 ? "" : hours === 1 ? "1 hour" : `${hours} hours`;
  const minutePart =
    rest === 0 ? "" : rest === 1 ? "1 minute" : `${rest} minutes`;
  return [hourPart, minutePart].filter(Boolean).join(" ");
}

// ── Recording a meeting in the app (the phone's recorder) ───────────────────

/**
 * What the phone's recorder makes (`spec/behavior/meetings.md` § Recording in
 * the app): one voice channel of AAC at a rate every phone's encoder takes,
 * so two hours is about 58 MB, well under `MAX_MEETING_RECORDING_BYTES`.
 *
 * The container is ADTS (`.aac`), not MPEG-4 (`.m4a`). An MPEG-4 file is
 * unreadable until the recorder closes it, so a phone that dies ninety
 * minutes into a meeting would leave nothing; an ADTS file is a run of
 * self-contained frames, and whatever was written before the app died plays.
 */
export const MEETING_RECORDER_FORMAT = {
  extension: "aac",
  mimeType: "audio/aac",
  sampleRate: 44_100,
  channels: 1,
  bitRate: 64_000,
} as const;

/** The name the recording carries to the server and shows on the web. */
export const MEETING_RECORDER_FILE_NAME = "Recorded in Frapp.aac";

/**
 * What a browser's recorder is asked for (#8011), the first it can make: Opus
 * in WebM, else MPEG-4 with whichever sound it puts in one (Chrome's is Opus,
 * Safari's should be AAC). Both are written in pieces, at the phone's bitrate.
 * Chrome's were decoded and sent through the server, a cut-off one included;
 * no Safari or Firefox has made one yet. The name follows the type, as
 * `MEETING_RECORDER_FILE_NAME` does.
 */
export const BROWSER_RECORDER_FORMATS = [
  {
    recorderType: "audio/webm;codecs=opus",
    mimeType: "audio/webm",
    fileName: "Recorded in Frapp.webm",
  },
  {
    recorderType: "audio/mp4",
    mimeType: "audio/mp4",
    fileName: "Recorded in Frapp.m4a",
  },
] as const;

/** About how large a recording of this length is. */
export function meetingRecorderBytes(seconds: number): number {
  return Math.ceil(
    (Math.max(0, seconds) * MEETING_RECORDER_FORMAT.bitRate) / 8,
  );
}

/**
 * About how long a recording of this size is: what a recording cut short by
 * the app closing is taken to be, since an ADTS file states no length.
 */
export function meetingRecorderSeconds(bytes: number): number {
  return Math.floor((Math.max(0, bytes) * 8) / MEETING_RECORDER_FORMAT.bitRate);
}

const MEGABYTE = 1024 * 1024;

/**
 * The free space a phone needs before recording starts: the longest
 * recording, a quarter again, and room for the phone itself to keep working.
 */
export function meetingRecorderSpaceNeeded(maxSeconds: number): number {
  return Math.ceil(meetingRecorderBytes(maxSeconds) * 1.25) + 50 * MEGABYTE;
}

/** Below this much free space a recording under way stops and is kept. */
export const MEETING_RECORDER_STOP_FREE_BYTES = 25 * MEGABYTE;

/** A recording left on the phone this long is deleted from it, unsent. */
export const MEETING_RECORDER_KEEP_DAYS = 7;

/** "0:07", "12:05", "1:02:33": the recorder's clock. */
export function meetingRecorderClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

/** "1 hour 12 minutes" inside a sentence. */
export function recordingLengthInWords(seconds: number): string {
  return meetingRecordingLengthLabel(seconds).toLowerCase();
}

/** "58 MB" or "640 KB", for the upload line. */
function sizeLabel(bytes: number): string {
  return bytes >= MEGABYTE
    ? `${Math.round(bytes / MEGABYTE)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Every line the recorder says, for the device it says them on. One row on
 * the minutes screen holds them, so each fits in three lines of caption.
 */
const recorderCopy = (on: {
  /** What holds the recording, after "this": "phone", "device". */
  device: string;
  /** What someone does to a button there. */
  press: "Tap" | "Press";
  /** The microphone was refused: where it is allowed. */
  microphoneDenied: string;
}) =>
  ({
    record: "Record",
    offer: `Set the ${on.device} on the table and record. Frapp writes it out as your notes.`,
    checking: "Getting the microphone ready",
    recording: "Recording",
    recordingHint:
      "Frapp keeps recording with the screen locked. Stop when the meeting ends.",
    paused: "Paused",
    pausedHint: "Nothing is being recorded until you carry on.",
    interruptedHint:
      "A call or another app took the microphone, so nothing is being recorded until you carry on.",
    stalledHint: "The microphone hasn't started. Stop, then record again.",
    stop: "Stop",
    /** The round controls' names, said by a screen reader. */
    pauseControl: "Pause recording",
    resumeControl: "Carry on recording",
    stopControl: "Stop recording",
    savingTitle: "Saving",
    uploadingTitle: "Uploading",
    transcribingTitle: "Transcribing",
    readyTitle: "Transcript ready",
    /**
     * The new look's one status row after a recording stops (#8045; Paul,
     * 2026-12-15, "as drawn"): a symbol and one line, in place of the four steps
     * the old look drew, with a second line only where the officer would otherwise wait.
     */
    status: {
      sending: (percent: number | null) =>
        percent === null
          ? "Sending recording"
          : `Sending recording ${percent}%`,
      drafting: "Drafting minutes",
      draftingNote: "You'll be notified when they're ready",
      offline: `Waiting for a connection · Saved on this ${on.device}`,
    },
    /**
     * The phone's own notice when the microphone is taken while Frapp is not
     * on screen (#8045). Local: it never leaves the phone.
     */
    pausedNoticeTitle: "Recording paused",
    pausedNoticeBody: (eventName: string) =>
      `Open Frapp to keep recording ${eventName.trim() || "your meeting"}.`,
    transcriptRow: (seconds: number) =>
      `Transcript, ${recordingLengthInWords(seconds)}`,
    stopTitle: "Stop recording?",
    stopBody: "The recording is uploaded and written out as your notes.",
    /**
     * Recording where it can't be written out (#5289): the audio stays on
     * this phone to listen back to.
     */
    offerOnPhone: `Writing out recordings isn't on for your chapter yet. The audio stays on this ${on.device} for ${MEETING_RECORDER_KEEP_DAYS} days so you can listen back; it isn't sent anywhere.`,
    /**
     * The AI limit is reached (#8890), said before anything is recorded:
     * where the recording is kept to play back, and where it can't be made.
     */
    limitKeeps: `The AI limit is reached, so this recording won't be written out. It stays on this ${on.device} for ${MEETING_RECORDER_KEEP_DAYS} days. Take notes too.`,
    limitRefuses:
      "The AI limit is reached, so a recording can't be written out. Type your notes instead.",
    stopBodyOnPhone: `The recording stays on this ${on.device} for ${MEETING_RECORDER_KEEP_DAYS} days.`,
    /** `until` in milliseconds: the day a kept recording leaves the phone. */
    onPhoneUntil: (until: number) =>
      `On this ${on.device} until ${new Date(until).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}.`,
    writeOut: "Write it out",
    /** Post on minutes whose recording is kept on this phone (#5289). */
    postOnPhoneTitle: "Post the minutes?",
    postOnPhoneConfirm: "Post",
    saving: "Saving the recording",
    uploading: (sentBytes: number, totalBytes: number) =>
      `Uploading the recording: ${totalBytes > 0 ? Math.floor((sentBytes / totalBytes) * 100) : 0}% of ${sizeLabel(totalBytes)}.`,
    upload: "Upload",
    tryAgain: "Try again",
    cancel: "Cancel",
    delete: "Delete",
    deleteTitle: "Delete the recording?",
    deleteBody: `It is removed from this ${on.device} and nothing is transcribed. This can't be undone.`,
    kept: (seconds: number) =>
      `A recording of ${recordingLengthInWords(seconds)} is on this ${on.device}, not yet uploaded.`,
    recovered: (seconds: number) =>
      `Frapp closed while it was recording. ${seconds < 60 ? "Less than a minute" : `About ${recordingLengthInWords(seconds)}`} was kept on this ${on.device}.`,
    uploadFailed: `The connection dropped and the upload didn't finish. The recording is safe on this ${on.device}.`,
    uploadRefused: `The upload was refused. The recording is safe on this ${on.device}.`,
    maxReached: (maxSeconds: number) =>
      `Recording stopped at ${recordingLengthInWords(maxSeconds)}, the longest Frapp takes.`,
    storageStopped: `This ${on.device} ran out of space, so recording stopped. What was recorded is kept.`,
    stoppedOutside:
      "Recording was stopped from outside Frapp. What was recorded is kept.",
    tooShort: `That recording is shorter than ${MIN_MEETING_RECORDING_SECONDS} seconds, so there is nothing to transcribe.`,
    microphoneDenied: on.microphoneDenied,
    notificationsDenied:
      "Android keeps a recording going with the screen off only while Frapp shows a notification. Allow notifications in Settings, then record.",
    openSettings: "Open Settings",
    lowStorage: (neededBytes: number) =>
      `This ${on.device} needs about ${sizeLabel(neededBytes)} free to record a meeting. Free some space, then record.`,
    /** Said on the web only (#8011): every phone has one. */
    noMicrophone: "No microphone was found. Connect one, then record.",
    startFailed:
      "The recording couldn't start. Close other apps using the microphone and try again.",
    startHung: `The microphone didn't open. ${on.press} Record to try again.`,
    lost: `The recording could no longer be found on this ${on.device}.`,
    elsewhere: (eventName: string) =>
      `This ${on.device} holds a recording of ${eventName}. Finish that one first.`,
    openElsewhere: "Open it",
    otherDevice:
      "A recording is being uploaded from another device. It shows here once it arrives.",
    transcribing: (seconds: number) =>
      `Transcribing ${recordingLengthInWords(seconds)} of audio. This takes a few minutes, and you can leave.`,
    stopTranscribing: "Stop transcribing",
    stopTranscribingTitle: "Stop transcribing?",
    stopTranscribingBody: "The recording is removed. Nothing is written out.",
    ready: (seconds: number) =>
      `From ${recordingLengthInWords(seconds)} of audio. Speakers are numbered, not named. The audio is deleted when the minutes are posted.`,
    /** The play control's names, said by a screen reader. */
    playAudio: "Play the recording",
    pauseAudio: "Pause the recording",
    scrubAudio: "Position in the recording",
    audioGone: "The recording can't be played right now.",
    /** The bar shown on every other screen while the phone records. */
    bar: (eventName: string) => `Recording ${eventName}`,
    barPaused: (eventName: string) => `Recording paused: ${eventName}`,
    barUploading: (sentBytes: number, totalBytes: number) =>
      `Uploading ${totalBytes > 0 ? Math.floor((sentBytes / totalBytes) * 100) : 0}%`,
    barUploadingFull: (eventName: string) =>
      `Uploading the recording of ${eventName}.`,
    barKept: "Recording not uploaded",
    barKeptFull: (eventName: string) =>
      `The recording of ${eventName} is on this ${on.device} and hasn't been uploaded.`,
    /** A recording kept on this phone on purpose (#5289). */
    barOnPhone: `Recording on this ${on.device}`,
    barOnPhoneFull: (eventName: string) =>
      `The recording of ${eventName} is kept on this ${on.device}. Delete it or post its minutes to record another meeting.`,
    barHint: "Opens the minutes this recording is for.",
  }) as const;

/** What the phone's recorder says. */
export const MEETING_RECORDER_COPY = recorderCopy({
  device: "phone",
  press: "Tap",
  microphoneDenied:
    "Frapp can't use the microphone. Allow it in Settings, then record.",
});

export type MeetingRecorderCopy = typeof MEETING_RECORDER_COPY;

/**
 * What it says in a browser or the desktop app (#8011), which may be on a
 * laptop, a tablet or a phone, and where a site can't open the setting that
 * allows the microphone.
 */
export const WEB_MEETING_RECORDER_COPY: MeetingRecorderCopy = recorderCopy({
  device: "device",
  press: "Press",
  microphoneDenied:
    "Frapp can't use the microphone. Allow it in your browser, then record.",
});

/** One turn of a transcript, as phone and web draw it: speaker leading. */
export interface TranscriptTurn {
  speaker: string | null;
  text: string;
}

/** "Speaker 2: words", split so the speaker can lead. */
const TRANSCRIPT_SPEAKER_LINE = /^([^:]{1,40}):\s+([\s\S]*)$/;

/**
 * A transcript read as its turns, one per non-empty line, each with its
 * speaker split off when the line names one, so the transcript screens on
 * phone and web lead every turn with its speaker in a quieter weight, as
 * Otter and Granola show theirs.
 */
export function transcriptTurns(transcript: string): TranscriptTurn[] {
  return transcript
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => {
      const match = TRANSCRIPT_SPEAKER_LINE.exec(line);
      return match
        ? { speaker: match[1] ?? null, text: match[2] ?? "" }
        : { speaker: null, text: line };
    });
}
