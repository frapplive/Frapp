import { MEETING_TEXT_SECTIONS, type MeetingSectionKey, type MeetingVote } from "./meetings";
import { MINUTES_TAB_COPY, MINUTES_TABS, type MinutesTab } from "./minutes-tabs";
import type { TranscriptTurn } from "./meeting-recording";
import { MINUTES_READ_COPY, minutesPreviewCuts } from "./minutes-read";
import { escapeRegExp } from "./regexp";
import type { StatusSymbolName } from "./component-words";

/**
 * Posted minutes on the meeting's own event page, past the tabs: the words
 * both apps draw them in, the parts of the record that open on a page of
 * their own (Announcements, Discussion, the transcript), and the
 * transcript's find (cutover 3B2 and 3B4, #7280 and #7287; boards R7Meeting,
 * R7Notes, R7Phones, R15Meetings). Which section sits in which tab is
 * `minutes-tabs.ts`; this is what each tab and part says once it is open,
 * so web (`apps/web/frapp/events/`) and the phone (`apps/mobile/frapp/events/`)
 * can't word or match it differently.
 */

/** The words of a posted meeting's tabs and parts, the same on both apps. */
export const MINUTES_PAGE_COPY = {
  /** The head's quiet line, before "43 of 50 came" (R7Meeting). */
  postedBy: (name: string | null, when: string) =>
    name ? `Minutes posted by ${name} ${when}` : `Minutes posted ${when}`,
  /** `when` for minutes posted on the meeting's own day, and on another. */
  postedAt: (time: string) => `at ${time}`,
  postedOn: (day: string) => `on ${day}`,
  /** What the tabs are of, for a screen reader. */
  tabsLabel: (eventName: string) => `Minutes of ${eventName}`,
  decisions: "Decisions",
  tabled: "Tabled",
  comingUp: "Coming up",
  /** A Coming up date that has its event in the calendar (R7Meeting). */
  onTheCalendar: "On the calendar",
  /** A Coming up date with no event yet, for who may make one (#7008). */
  addToCalendar: "Add to Calendar",
  due: MINUTES_READ_COPY.due,
  overdue: MINUTES_READ_COPY.overdue,
  /** The status words on a Yours row's symbol. */
  done: "Done",
  notDone: "Open",
  showAll: MINUTES_READ_COPY.showAll,
  showFewer: MINUTES_READ_COPY.showFewer,
  /** The page's ⋯, for whoever may edit the minutes (R15: never a button once posted). */
  editMinutes: MINUTES_READ_COPY.menu.editMinutes,
  loading: "Loading the minutes",
  cantLoad: "Couldn't load the minutes",
  /** Minutes with no event that are gone, or not this reader's (#7809). */
  gone: "These minutes aren't here.",
  /** Their page's back arrow: Calendar, where minutes are found (#7809). */
  back: "Calendar",
  /** A part's address that names nothing these minutes hold. */
  partGone: "This part of the minutes isn't here.",
  /** The Tasks tab (3B3, #7286; R3EventPast, R7Phones 4). */
  tasks: {
    open: "Open",
    overdue: (count: number) => `${count} overdue`,
    done: "Done",
    /** Items the minutes hold that never became a task. */
    notTasks: "Not tasks",
    notATask: "Suggested",
    /**
     * A Not tasks row's people chip, for whoever may give tasks (#6062;
     * Winston, 2026-11-25: "i want to be able to assign people to tasks
     * from the minutes"): tick people, and closing the finder makes the
     * task theirs.
     */
    assign: "Assign",
    assignLabel: (title: string) => `Assign ${title}`,
    /**
     * The row's button beside Assign: New task's own form, opened on the
     * item (#6062). One action is a button, never a menu of one.
     */
    makeTask: "Make a task",
    makeTaskOf: (title: string) => `Make a task of ${title}`,
    /**
     * Whose tasks the tab lists, under the section's Filter button (Paul,
     * 2026-11-24 and 12-01: no switcher over a list; the board's
     * "Mine | All" predates the ruling).
     */
    whose: "Whose tasks",
    everyones: "Everyone's",
    mine: "Mine",
    /** The line over the list while Mine is on, before its Show all. */
    mineOnly: "Only yours",
    /** Minutes with no action items. */
    none: "These minutes have no action items.",
    loading: "Loading the tasks",
    cantLoad: "Couldn't load these tasks",
  },
  /** The People tab (3B3, #7286; R7Phones 4): who came, and who didn't. */
  people: {
    didntCome: "Didn't come",
    came: "Came",
    status: {
      here: "Here",
      late: "Late",
      excused: "Excused",
      absent: "Absent",
    },
    nobody: "Nobody was marked at this meeting.",
  },
  transcript: {
    title: MINUTES_TAB_COPY.transcript,
    find: "Search the transcript",
    voices: (count: number) => (count === 1 ? "1 voice" : `${count} voices`),
    noMatch: (query: string) => `No lines say “${query.trim()}”`,
    matches: (count: number) => (count === 1 ? "1 line" : `${count} lines`),
  },
} as const;

/**
 * A Yours row's symbol and its word, by where its task stands: the green
 * check once done, the yellow clock until then, and the clock worded Overdue
 * once it is past its due (principle 7: status is a symbol, its word on
 * tap or hover).
 */
export const MINUTES_YOURS_STATUS = {
  done: { status: "done", word: MINUTES_PAGE_COPY.done },
  todo: { status: "waiting", word: MINUTES_PAGE_COPY.notDone },
  overdue: { status: "late", word: MINUTES_PAGE_COPY.overdue },
} as const satisfies Record<
  "done" | "todo" | "overdue",
  { status: StatusSymbolName; word: string }
>;

/** How many rows of a Tasks section show before "Show all" (R3EventPast: three). */
export const MINUTES_TASKS_SHOWN = 3;

/** How many rows of a People section show before "Show all" (R7Phones 4: eight). */
export const MINUTES_PEOPLE_SHOWN = 8;

/** A People row's symbol, by how the member was marked (the MANIFEST's four). */
export const MINUTES_PERSON_STATUS = {
  here: { status: "done", word: MINUTES_PAGE_COPY.people.status.here },
  late: { status: "late", word: MINUTES_PAGE_COPY.people.status.late },
  excused: { status: "excused", word: MINUTES_PAGE_COPY.people.status.excused },
  absent: { status: "absent", word: MINUTES_PAGE_COPY.people.status.absent },
} as const satisfies Record<
  "here" | "late" | "excused" | "absent",
  { status: StatusSymbolName; word: string }
>;

/** How many decisions show before "Show all" (R7Notes: three, the first open). */
export const MINUTES_DECISIONS_SHOWN = 3;

/**
 * Whether Notes cuts its decisions at {@link MINUTES_DECISIONS_SHOWN} behind
 * "Show all": the minutes' own preview rule, so four decisions show whole
 * rather than "Show all 4" hiding one.
 */
export function minutesDecisionsCut(count: number): boolean {
  return minutesPreviewCuts(count, MINUTES_DECISIONS_SHOWN);
}

/**
 * A decision's vote as the new look words it (R7Notes, R15Meetings): "Passed
 * 31 to 5", "Passed, nobody against", "Didn't pass, 12 to 20", with the
 * abstentions after when there were any. Passed is a majority of the votes
 * cast; a tie doesn't pass. Empty when the minutes recorded no count.
 */
export function minutesVoteOutcome(vote: MeetingVote | null | undefined): string {
  if (!vote || vote.for + vote.against + vote.abstain === 0) return "";
  const abstaining = vote.abstain > 0 ? `, ${vote.abstain} abstaining` : "";
  if (vote.for > vote.against) {
    return vote.against === 0
      ? `Passed, nobody against${abstaining}`
      : `Passed ${vote.for} to ${vote.against}${abstaining}`;
  }
  return `Didn't pass, ${vote.for} to ${vote.against}${abstaining}`;
}

/**
 * The tab an address names (`&tab=notes`), when it is one the page shows;
 * otherwise the first. A stale or mistyped link lands on Summary, never on
 * an empty page.
 */
export function minutesTabFromAddress(
  value: string | null | undefined,
  tabs: readonly MinutesTab[],
): MinutesTab | null {
  const first = tabs[0] ?? null;
  if (!value) return first;
  return (MINUTES_TABS as readonly string[]).includes(value) &&
    tabs.includes(value as MinutesTab)
    ? (value as MinutesTab)
    : first;
}

/**
 * What the address carries for a tab: nothing for the first, which is
 * where the page opens anyway, so a shared link stays short.
 */
export function minutesTabAddressValue(
  tab: MinutesTab,
  tabs: readonly MinutesTab[],
): string | null {
  return tab === tabs[0] ? null : tab;
}

/** A part of the record with a page of its own: a long text section, or the transcript. */
export type MinutesPart =
  | Exclude<(typeof MEETING_TEXT_SECTIONS)[number], "tldr" | "summary">
  | "transcript";

const PARTS: readonly string[] = [
  ...MEETING_TEXT_SECTIONS.filter((key) => key !== "tldr" && key !== "summary"),
  "transcript",
];

/** Whether an address's `part` names a part that can open on its own page. */
export function isMinutesPart(value: unknown): value is MinutesPart {
  return typeof value === "string" && PARTS.includes(value);
}

/** Whether a Notes row opens a part (every row the layout draws does). */
export function minutesPartOf(
  key: MeetingSectionKey | "transcript",
): MinutesPart | null {
  return isMinutesPart(key) ? key : null;
}

/** One stretch of a turn's words, marked when it is what was searched for. */
export interface TranscriptPiece {
  text: string;
  found: boolean;
}

/** A turn as the find draws it: the speaker and the words, cut where they match. */
export interface TranscriptFoundTurn {
  /** Its place in the whole transcript, a stable key while the find narrows. */
  index: number;
  speaker: string | null;
  pieces: TranscriptPiece[];
}

/** Spaces and case don't count, so "kitchen  Crew" finds "kitchen crew". */
function findPattern(query: string): RegExp | null {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  return new RegExp(words.map(escapeRegExp).join("\\s+"), "giu");
}

/** `text` cut into pieces, the stretches that match marked. */
export function transcriptPieces(text: string, query: string): TranscriptPiece[] {
  return piecesOf(text, findPattern(query));
}

function piecesOf(text: string, pattern: RegExp | null): TranscriptPiece[] {
  if (!pattern) return [{ text, found: false }];
  // `matchAll` starts from the pattern's `lastIndex`, which a `test` left.
  pattern.lastIndex = 0;
  const pieces: TranscriptPiece[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > at) pieces.push({ text: text.slice(at, start), found: false });
    pieces.push({ text: match[0], found: true });
    at = start + match[0].length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), found: false });
  return pieces.length > 0 ? pieces : [{ text, found: false }];
}

/**
 * The transcript's find (R15Meetings, "Search the transcript"): with no
 * query every turn, whole; with one, only the turns whose words or speaker
 * say it, the words found marked. Case and spacing don't count.
 */
export function transcriptFind(
  turns: readonly TranscriptTurn[],
  query: string,
): TranscriptFoundTurn[] {
  const pattern = findPattern(query);
  const all = turns.map((turn, index) => ({ turn, index }));
  const kept = pattern
    ? all.filter(({ turn }) => {
        pattern.lastIndex = 0;
        const inText = pattern.test(turn.text);
        pattern.lastIndex = 0;
        return inText || (!!turn.speaker && pattern.test(turn.speaker));
      })
    : all;
  return kept.map(({ turn, index }) => ({
    index,
    speaker: turn.speaker,
    pieces: piecesOf(turn.text, pattern),
  }));
}

/** How many different voices speak, by the names their turns carry. */
export function transcriptVoiceCount(turns: readonly TranscriptTurn[]): number {
  return new Set(
    turns
      .map((turn) => turn.speaker?.trim().toLowerCase())
      .filter((speaker): speaker is string => !!speaker),
  ).size;
}

/**
 * A voice nobody has named: "Speaker 4", as the transcriber numbers them
 * (`spec/behavior/meetings.md`). Drawn as a plain chip, never a face.
 */
export function isNumberedSpeaker(speaker: string | null | undefined): boolean {
  return !!speaker && /^speaker\s+\d+$/i.test(speaker.trim());
}
