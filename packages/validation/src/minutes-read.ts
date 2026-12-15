import {
  parseMinutesNotes,
  shownMeetingSections,
  meetingSectionHasContent,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingSectionKey,
  type MinutesNoteLine,
} from "./meetings";
import { aiSuggestionRefusalLine } from "./ai-suggestion-copy";
import { MEETING_LIST_COPY, meetingSectionLabel } from "./meeting-copy";
import {
  TASK_AUDIENCE_COPY,
  taskGroupLabel,
  type TaskWho,
} from "./task-audience";
import { taskTitleFrom } from "./task-suggestion-guess";

/**
 * Minutes as both apps lay them out to read (#5562; Paul, 2026-11-19:
 * "Scrolling through the minutes, nothing stands out"). Each kind of thing
 * has its own shape, so a scroll says what it is before a word is read:
 * dates are tiles, decisions lead with a bold headline, action items are a
 * checklist, the notes are topics that open in place. Web
 * (`minutes-page.tsx`) and the phone (`minutes-body.tsx`) both read their
 * layout, words and counts from here, so switching between them never
 * feels like two systems (Paul, 2026-11-19).
 */

/**
 * Why making an action item a task was refused (#6178), in words an officer
 * can act on; null for a code this build has no words for. The route accepts
 * a suggestion that turned up meanwhile in the item's place, so its refusals
 * are worded as the card words them.
 */
export function actionItemTaskRefusalLine(
  code: string | null | undefined,
): string | null {
  switch (code) {
    case "meeting.action_item.already_task":
      return "This action item is already a task.";
    case "meeting.action_item.changed":
      return "These minutes changed. Check the item and try again.";
    case "meeting.action_item.not_posted":
      return "Post the minutes first, then make their action items tasks.";
    case "meeting.action_item.empty":
      return "This action item has no words to make a task of.";
    default:
      return aiSuggestionRefusalLine(code);
  }
}

/** The words of the read view and its ⋯ menu, the same on web and phone. */
export const MINUTES_READ_COPY = {
  readSummary: "Read the full summary",
  hideSummary: "Hide the summary",
  showAll: (count: number) => `Show all ${count}`,
  showFewer: "Show fewer",
  allTopics: (count: number) => `Show all ${count} topics`,
  mine: "Mine",
  all: (count: number) => `All ${count}`,
  /** What Mine and All are views of, for a screen reader. */
  whoseActionItems: "Whose action items",
  done: (count: number) => `${count} done`,
  points: (count: number) => (count === 1 ? "1 point" : `${count} points`),
  nobodyNamed: "Nobody named yet",
  /**
   * An action item's way to the task it became (#6051); its Create task is
   * the suggested-task card's own (`AI_SUGGESTION_COPY.accept`).
   */
  openTask: "Open task",
  due: (day: string) => `Due ${day}`,
  /** An item whose task is past its due and not done (#6245). */
  overdue: "Overdue",
  yours: "Yours",
  attendance: "Attendance",
  attendanceNone: "Not taken",
  attended: (count: number) => `${count} attended`,
  /** The jump bar's label, for a screen reader. */
  jumpLabel: "Jump to a section",
  /** The ⋯ menu, in the order both apps draw it. */
  menu: {
    label: "More",
    editDetails: "Edit details",
    /**
     * The event page's row for the minutes' kind alone: the event's own Edit
     * there owns its name and time (sweep 12-14, finding 6).
     */
    editType: "Change minutes type",
    editMinutes: "Edit minutes",
    attendance: "Mark who was there",
    copyLink: "Copy link",
    openEvent: "Open event",
    transcript: "Transcript",
    delete: "Delete minutes",
  },
  linkCopied: "Link copied",
  /**
   * Notes that are a pasted transcript fold into a card (#5562; Paul,
   * 2026-11-19: a pasted Wispr Flow transcript made "the infinite scroll").
   */
  pastedTranscript: {
    title: "Pasted transcript",
    words: (count: number) =>
      count === 1 ? "1 word" : `${count.toLocaleString("en-US")} words`,
    view: "View",
    hide: "Hide",
    remove: "Remove",
    removeTitle: "Remove the pasted transcript?",
    removeBody: "Your notes box empties. A draft already written stays.",
  },
  /** Edit details: the meeting's facts in one form. */
  details: {
    title: "Details",
    name: "Name",
    when: "When",
    type: "Type",
    whoCanRead: "Who can read",
    starts: "Starts",
    ends: "Ends",
    everyone: "Everyone the event invites",
    someRoles: (roles: string) => `Members invited by role: ${roles}`,
    changeWho: "Change who's invited",
    otherLabel: "What kind of meeting (optional)",
    endBeforeStart: "End after it starts.",
    startRequired: "Pick when it starts.",
    eventNote:
      "Name, time and who can read belong to the meeting's event, so changing them here changes the event too.",
    /** On the event page, where the event's own Edit is beside it. */
    /** The form's title and its toast when it holds the kind alone. */
    typeTitle: "Minutes type",
    typeSaved: "Type saved",
    typeOnly:
      "The name and time are the event's: change them with the event's Edit.",
    eventOnly:
      "You can change the type. The name, time and who can read belong to the event, which only someone who can edit events can change.",
    save: "Save",
    saved: "Details saved",
    saveFailed: "Couldn't save the details",
    nameRequired: "Give the meeting a name.",
  },
} as const;

/** How many of a list show before "Show all". */
export const MINUTES_PREVIEW = {
  decisions: 4,
  action_items: 4,
  announcements: 4,
  topics: 5,
} as const;

/**
 * Whether a list of `count` cuts at `preview`: a list one longer than the
 * preview shows whole, since "Show all" would only hide one line.
 */
export function minutesPreviewCuts(count: number, preview: number): boolean {
  return count > preview + 1;
}

interface MinutesAttendees {
  present: readonly string[];
  late: readonly string[];
  excused: readonly string[];
}

/** Whether anyone was marked present, late or excused. */
export function minutesHaveAttendees(
  attendees: MinutesAttendees | null | undefined,
): boolean {
  return (
    !!attendees &&
    attendees.present.length +
      attendees.late.length +
      attendees.excused.length >
      0
  );
}

/**
 * Who was there, as the groups the minutes list them in: present, late,
 * excused, each only when it holds someone.
 */
export function minutesAttendeeGroups(
  attendees: MinutesAttendees | null | undefined,
): { label: string; ids: readonly string[] }[] {
  if (!attendees) return [];
  return [
    { label: MEETING_LIST_COPY.present, ids: attendees.present },
    { label: MEETING_LIST_COPY.late, ids: attendees.late },
    { label: MEETING_LIST_COPY.excused, ids: attendees.excused },
  ].filter((group) => group.ids.length > 0);
}

/**
 * Whether the meeting is over, by its event's end (its start when it has
 * none). Marking who was there by hand waits for it: a member marked while
 * check-in is open could no longer check in themselves.
 */
export function meetingHasEnded(
  meeting: { event_start_time: string; event_end_time?: string | null },
  now: number = Date.now(),
): boolean {
  const end = Date.parse(meeting.event_end_time ?? meeting.event_start_time);
  return Number.isFinite(end) && end <= now;
}

/** The Attendance row's detail: "12 attended", or "Not taken". */
export function minutesAttendanceDetail(
  attendees: MinutesAttendees | null | undefined,
): string {
  if (!attendees || !minutesHaveAttendees(attendees)) {
    return MINUTES_READ_COPY.attendanceNone;
  }
  return MINUTES_READ_COPY.attended(
    attendees.present.length + attendees.late.length,
  );
}

/**
 * An action item's line under it: who, when, and how far a task for a group
 * has got. The same words on the web and the phone, for every minutes
 * reader. A task past its own due says "Overdue" in place of the day the
 * minutes named, which the task may since have moved from (#6245).
 */
export function minutesActionMeta(parts: {
  owner: string;
  dueLabel: string | null;
  group: { done: number; total: number } | null;
  done: boolean;
  overdue?: boolean;
}): string {
  return [
    parts.owner,
    parts.overdue && !parts.done
      ? MINUTES_READ_COPY.overdue
      : parts.dueLabel
        ? MINUTES_READ_COPY.due(parts.dueLabel)
        : null,
    parts.group && !parts.done
      ? `${parts.group.done} of ${parts.group.total} done`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What a screen reader hears before an action item's text. */
export function minutesActionStatePrefix(
  done: boolean,
  hasTask: boolean,
  overdue = false,
): string {
  if (done) return "Done: ";
  if (!hasTask) return "";
  return overdue ? "Overdue: " : "Not done yet: ";
}

/**
 * The sections the read view draws as their own blocks, in order. The
 * Summary isn't one once there is a TL;DR: it opens under the TL;DR, behind
 * "Read the full summary", so the gist is said once (#5562). Attendees are a
 * row of their own, under the rest.
 */
export function minutesReadSections(
  template: readonly MeetingSectionKey[],
  content: MeetingContent,
): MeetingSectionKey[] {
  const hasTldr = meetingSectionHasContent(content, "tldr");
  return shownMeetingSections(template, content).filter(
    (key) =>
      key !== "attendees" &&
      meetingSectionHasContent(content, key) &&
      !(key === "summary" && hasTldr),
  );
}

/** A jump bar stop: a section and how many it holds. */
export interface MinutesJump {
  key: MeetingSectionKey;
  label: string;
  count: number;
}

/**
 * The jump bar's stops (#5562): the sections a member scrolls for, each with
 * its count, and only where there's something to jump to.
 */
export function minutesJumps(
  sections: readonly MeetingSectionKey[],
  content: MeetingContent,
): MinutesJump[] {
  const stops: MinutesJump[] = [];
  const add = (key: MeetingSectionKey, count: number) => {
    if (sections.includes(key)) {
      stops.push({ key, label: meetingSectionLabel(key), count });
    }
  };
  add("dates", content.dates.length);
  add("decisions", content.decisions.length);
  add("action_items", content.action_items.length);
  add("tabled", content.tabled.length);
  add("announcements", minutesSectionCount(content, "announcements") ?? 0);
  add("discussion_log", minutesSectionCount(content, "discussion_log") ?? 0);
  return stops.length > 1 ? stops : [];
}

/**
 * What a long text section counts, wherever it is drawn with a number (the
 * jump bar, the new look's Notes rows): an announcement per line, a topic
 * per heading of the notes. Null for a section with nothing to count.
 */
export function minutesSectionCount(
  content: MeetingContent,
  key: MeetingSectionKey,
): number | null {
  if (key === "announcements") return minutesLines(content.announcements);
  if (key === "discussion_log") {
    return minutesTopics(content.discussion_log).length;
  }
  return null;
}

/** How many lines a text section holds. */
export function minutesLines(text: string): number {
  return text.split("\n").filter((line) => line.trim().length > 0).length;
}

/** A dated item's tile: "NOV" over "28", and the weekday under the words. */
export interface MinutesDateTile {
  month: string;
  day: string;
  weekday: string;
  /**
   * The line beside the tile: the weekday, and the year when it isn't this
   * one ("Tuesday", "Friday, 2027"). The tile already shows the month and
   * day, so the line never says them again (Paul, 2026-11-19: "double
   * listings", on a line that read "Tuesday, Tuesday, December 15").
   */
  line: string;
}

/** `2026-11-28` as its tile, read as a calendar day wherever the reader is. */
export function minutesDateTile(
  date: string,
  now: Date = new Date(),
): MinutesDateTile {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) {
    return { month: "", day: "", weekday: "", line: "" };
  }
  const at = new Date(year, month - 1, day, 12);
  const weekday = at.toLocaleDateString("en-US", { weekday: "long" });
  return {
    month: at.toLocaleDateString("en-US", { month: "short" }).toUpperCase(),
    day: String(day),
    weekday,
    line: year === now.getFullYear() ? weekday : `${weekday}, ${year}`,
  };
}

/** One topic of the notes, with the lines under it. */
export interface MinutesTopic {
  /** Null for lines written before the first topic, or with no topics. */
  title: string | null;
  lines: MinutesNoteLine[];
}

/**
 * The notes outline as topics (#5562), each opened in place on both apps.
 * Notes typed by hand with no topics come back as one untitled topic.
 */
export function minutesTopics(text: string): MinutesTopic[] {
  const topics: MinutesTopic[] = [];
  for (const line of parseMinutesNotes(text, { outline: true })) {
    if (line.kind === "topic") {
      topics.push({ title: line.text, lines: [] });
      continue;
    }
    let current = topics[topics.length - 1];
    if (!current) {
      current = { title: null, lines: [] };
      topics.push(current);
    }
    current.lines.push(line);
  }
  return topics.filter((topic) => topic.title || topic.lines.length > 0);
}

/** An action item with its place in the stored list (which its task is keyed by). */
export interface MinutesActionRow {
  item: MeetingActionItem;
  index: number;
  mine: boolean;
}

/**
 * Action items as the checklist lists them (#5562): the reader's own first,
 * then the ones with a due day, soonest first, then the rest as written.
 * Each keeps its stored place, which its task is keyed by. An item made a
 * task for named people is the reader's when they are one of them, as its
 * line names them (#6245); otherwise it is whoever the minutes named.
 */
export function minutesActionRows(
  items: readonly MeetingActionItem[],
  viewerId: string | null,
  marks?: ReadonlyMap<
    number,
    { who?: { assignee_ids: readonly string[] } | null }
  >,
): MinutesActionRow[] {
  const rows = items.map((item, index) => {
    const people = marks?.get(index)?.who?.assignee_ids ?? [];
    return {
      item,
      index,
      mine:
        !!viewerId &&
        (people.length > 0
          ? people.includes(viewerId)
          : item.owner_user_id === viewerId ||
            (item.assignee_ids ?? []).includes(viewerId)),
    };
  });
  const rank = (row: MinutesActionRow) =>
    row.mine ? 0 : row.item.due_date ? 1 : 2;
  // Undated last within a rank too: the reader's own with a due day first.
  const byDue = (a: MinutesActionRow, b: MinutesActionRow) => {
    const x = a.item.due_date;
    const y = b.item.due_date;
    if (x && y) return x.localeCompare(y);
    return x ? -1 : y ? 1 : 0;
  };
  return rows.sort(
    (a, b) => rank(a) - rank(b) || byDue(a, b) || a.index - b.index,
  );
}

/**
 * An action item's words as Frapp matches them, the way the server keys its
 * suggestion (`actionItemKey` in `minutes-task-proposals.ts`, before the
 * hash): case, spacing and punctuation don't count, so a tidied item is
 * still the same item.
 */
export function minutesActionItemMatchKey(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Each action item's waiting suggested task, by the item's place in the
 * list (#6051): the row's Create task decides that suggestion, so the task
 * is the one the card would make and the card stops offering it. Two items
 * that read the same were one suggestion, so only the first gets it. A
 * suggestion carries the item's words as its quote.
 */
export function minutesActionSuggestions<
  T extends { quote: string | null; task: { title: string } | null },
>(
  items: readonly MeetingActionItem[],
  suggestions: readonly T[],
): Map<number, T> {
  const byKey = new Map<string, T>();
  for (const suggestion of suggestions) {
    if (!suggestion.task) continue;
    const key = minutesActionItemMatchKey(
      suggestion.quote ?? suggestion.task.title,
    );
    if (key && !byKey.has(key)) byKey.set(key, suggestion);
  }
  const result = new Map<number, T>();
  const seen = new Set<string>();
  items.forEach((item, index) => {
    const key = minutesActionItemMatchKey(item.text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    const suggestion = byKey.get(key);
    if (suggestion) result.set(index, suggestion);
  });
  return result;
}

/**
 * The action items an officer may make a task from the item itself (#6178),
 * by their place in the list, once the minutes' marks are read: not one
 * already a task (it has a mark), not a second item that reads the same as
 * an earlier one (the server keys them as one item, so it is that item's
 * task), and not one with no words to key. Before the marks are read
 * (`marks` undefined) none is offered, since any item may already be a task.
 */
export function minutesActionMakeable(
  items: readonly MeetingActionItem[],
  marks: ReadonlyMap<number, unknown> | undefined,
): ReadonlySet<number> {
  const result = new Set<number>();
  if (!marks) return result;
  const seen = new Set<string>();
  items.forEach((item, index) => {
    const key = minutesActionItemMatchKey(item.text);
    if (!key || seen.has(key)) return;
    seen.add(key);
    if (!marks.has(index)) result.add(index);
  });
  return result;
}

/**
 * Who an action item is for, for its line (#6051): once it is a task, who
 * the task went to ("Jake", "Sam and Alex", "Everyone in Cabinet"), which
 * every minutes reader is told (#6245); before that, whoever the minutes
 * named, else "Nobody named yet". `nameOf` gives a member's name as the app
 * writes it.
 */
export function minutesActionOwner(parts: {
  ownerId: string | null;
  task: {
    who: {
      audience: string | null;
      audience_name: string | null;
      assignee_ids: readonly string[];
    };
  } | null;
  group: { total: number } | null;
  nameOf: (userId: string) => string;
}): string {
  const who = parts.task?.who;
  if (who?.audience && who.audience !== "people") {
    return taskGroupLabel({
      audience: who.audience,
      target_name: who.audience_name,
      total: parts.group?.total ?? 0,
    });
  }
  if (who && who.assignee_ids.length > 0) {
    return TASK_AUDIENCE_COPY.peopleNames(who.assignee_ids.map(parts.nameOf));
  }
  return parts.ownerId
    ? parts.nameOf(parts.ownerId)
    : MINUTES_READ_COPY.nobodyNamed;
}

/**
 * What the task form opens on for an action item with no suggestion waiting
 * (#6178): its words (cut to a title as the server cuts them), the member
 * the minutes named and the day they gave. People only, and a day only with
 * no subtasks, since the route takes nothing else.
 */
export function actionItemTaskSeed(item: MeetingActionItem): {
  title: string;
  who: TaskWho | null;
  dueDay: string | null;
  dueAt: null;
  subtasks: readonly string[];
  peopleOnly: true;
  dayOnly: true;
} {
  return {
    title: taskTitleFrom(item.text),
    who: item.owner_user_id
      ? { kind: "person", userId: item.owner_user_id }
      : null,
    dueDay: item.due_date ?? null,
    dueAt: null,
    subtasks: [],
    peopleOnly: true,
    dayOnly: true,
  };
}

/** Past this many characters, notes read as a pasted transcript. */
export const MINUTES_PASTED_TRANSCRIPT_CHARS = 3000;
/** "12:04" or "1:02:33" at the start of a line, the way transcripts mark time. */
const TIMESTAMPED_LINE = /^\s*\[?\(?\d{1,2}:\d{2}(?::\d{2})?\b/;

/**
 * Whether the notes are a pasted transcript rather than notes typed by hand
 * (#5562): long, or stamped with times line after line. Both apps fold such
 * notes into a card instead of a box that scrolls forever.
 */
export function notesLookLikeTranscript(text: string): boolean {
  if (text.length > MINUTES_PASTED_TRANSCRIPT_CHARS) return true;
  const lines = text.split("\n").filter((line) => line.trim().length > 0);
  const stamped = lines.filter((line) => TIMESTAMPED_LINE.test(line)).length;
  return stamped >= 3 && stamped >= lines.length / 2;
}

/** How many words the notes hold, for the transcript card. */
export function notesWordCount(text: string): number {
  return text.split(/\s+/).filter((word) => word.length > 0).length;
}
