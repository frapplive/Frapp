import { agendaMatterKey, type EventAgendaItem } from "./event-agenda";
import {
  MEETING_TABLED_MAX_ITEMS,
  MEETING_TABLED_MAX_TIMES,
  MEETING_VOTE_MAX,
  readMeetingContent,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingDateItem,
  type MeetingDecision,
  type MeetingTabledItem,
  type MeetingType,
} from "./meetings";

/**
 * The minutes' section editor, shared by the web's page
 * (`apps/web/components/meetings/minutes-page.tsx`) and the phone's
 * (`apps/mobile/components/minutes/minutes-editor.tsx`, #4412), so the two
 * clean, compare and word a save the same way and never feel like two
 * systems (Paul, 2026-11-19).
 */

/**
 * How long typing rests before a draft saves itself, the way Google Docs and
 * Notion save (Paul, 2026-11-16: no Save button to chase): the section
 * editor's wait on both apps, and the phone's Summary note's.
 */
export const MINUTES_AUTOSAVE_MS = 1200;

/** What the editor holds: the minutes' type and their words. */
export type MinutesEditDraft = {
  meeting_type: MeetingType;
  other_label: string;
  content: MeetingContent;
};

/** Stored minutes as the editor holds them. */
export function minutesEditDraftOf(meeting: {
  meeting_type: string;
  other_label: string | null;
  content: unknown;
}): MinutesEditDraft {
  return {
    meeting_type: meeting.meeting_type as MeetingType,
    other_label: meeting.other_label ?? "",
    content: readMeetingContent(meeting.content),
  };
}

/** What a save sends: blank rows dropped and text trimmed at the ends. */
export function cleanMeetingContent(content: MeetingContent): MeetingContent {
  return {
    ...content,
    decisions: content.decisions
      .map((decision) => ({
        ...decision,
        text: decision.text.trim(),
        headline: decision.headline?.trim() || null,
      }))
      .filter((decision) => decision.text.length > 0),
    dates: content.dates
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0 && item.date.length > 0),
    // Cleared details go as null, so the save clears them rather than
    // keeping the stored ones (a save without the field keeps them).
    action_items: content.action_items
      .map((item) => ({
        ...item,
        text: item.text.trim(),
        details: item.details?.trim() || null,
      }))
      .filter((item) => item.text.length > 0),
    tabled: content.tabled
      .map((item) => ({ ...item, text: item.text.trim() }))
      .filter((item) => item.text.length > 0),
  };
}

/**
 * A draft as a save would store it: blank rows gone, ends trimmed. Two
 * drafts that only differ in a trailing space are the same, so a pause
 * after typing a space saves nothing and nothing typed is trimmed away.
 */
export function minutesStoredForm(draft: MinutesEditDraft): string {
  const cleaned = cleanMeetingContent(draft.content);
  // The server stores no details rather than empty ones.
  const content = {
    ...cleaned,
    action_items: cleaned.action_items.map(({ details, ...item }) =>
      details ? { ...item, details } : item,
    ),
  };
  const text = Object.fromEntries(
    Object.entries(content).map(([key, value]) => [
      key,
      typeof value === "string" ? value.trim() : value,
    ]),
  );
  return JSON.stringify({
    meeting_type: draft.meeting_type,
    other_label: draft.meeting_type === "other" ? draft.other_label.trim() : "",
    content: text,
  });
}

/** Whether two drafts would store the same minutes. */
export function sameMinutesDraft(
  a: MinutesEditDraft,
  b: MinutesEditDraft,
): boolean {
  return minutesStoredForm(a) === minutesStoredForm(b);
}

/**
 * Whether a Coming up row has words and no day. A save drops it (Coming up
 * is days), so Done and Post stop and say so rather than lose it.
 */
export function minutesDatesMissingDay(content: MeetingContent): boolean {
  return content.dates.some(
    (item) => item.text.trim().length > 0 && item.date.length === 0,
  );
}

/**
 * The agenda items the Tabled section offers as one-tap chips (#5534): each
 * with words that isn't tabled already.
 */
export function minutesTablingOffers(
  agenda: readonly EventAgendaItem[],
  tabled: readonly MeetingTabledItem[],
): EventAgendaItem[] {
  const tabledWords = new Set(tabled.map((item) => agendaMatterKey(item.text)));
  return agenda.filter(
    (item) =>
      item.text.trim().length > 0 &&
      !tabledWords.has(agendaMatterKey(item.text)),
  );
}

/**
 * The Tabled row a chip adds. One carried from an earlier Tabled list keeps
 * its first meeting and counts once more.
 */
export function tabledRowFromAgenda(item: EventAgendaItem): MeetingTabledItem {
  const from = item.tabled_from;
  return {
    text: item.text,
    first_meeting_id: from?.meeting_id ?? null,
    first_start_time: from?.start_time ?? null,
    times: from ? Math.min(from.times + 1, MEETING_TABLED_MAX_TIMES) : 1,
  };
}

/**
 * The minutes' Tabled list with every item the meeting's agenda marked
 * Tabled on it (#6478, `spec/behavior/meetings.md` § Tabled items). The
 * agenda's mark is the source for its own items:
 *
 * - each marked item is on the list: by a row carrying its id
 *   (`agenda_item_id`), or by a row with the same words that the
 *   minute-taker or the draft wrote, which counts for it but stays theirs
 *   (it takes no link); otherwise a linked row is added at the end with the
 *   item's lineage (`tabledRowFromAgenda`), so a hand-edit or a draft never
 *   drops one;
 * - a linked row whose item the agenda no longer marks (un-marked, or
 *   removed from the agenda) comes off, since un-marking is how one is
 *   taken back. A linked row a phone build saved without its link reads
 *   as one with the same words, so it is kept and not added twice.
 *
 * Rows nobody linked are the minute-taker's and are left as they are, so
 * un-marking never takes off a row someone wrote. The
 * list stays within `MEETING_TABLED_MAX_ITEMS`: a marked item past it is
 * not added (an agenda holds as many items as the list does, so only a list
 * already full of other matters meets it).
 */
export function withAgendaTabled(
  tabled: readonly MeetingTabledItem[],
  agenda: readonly EventAgendaItem[],
): MeetingTabledItem[] {
  const marked = agenda.filter(
    (item) => item.tabled === true && item.text.trim().length > 0,
  );
  const markedIds = new Set(marked.map((item) => item.id));
  const out: MeetingTabledItem[] = tabled.filter(
    (row) => !row.agenda_item_id || markedIds.has(row.agenda_item_id),
  );
  for (const item of marked) {
    if (out.some((row) => row.agenda_item_id === item.id)) continue;
    const key = agendaMatterKey(item.text);
    if (out.some((row) => agendaMatterKey(row.text) === key)) continue;
    if (out.length < MEETING_TABLED_MAX_ITEMS) {
      out.push({ ...tabledRowFromAgenda(item), agenda_item_id: item.id });
    }
  }
  return out;
}

/**
 * The note under a Tabled row in the minutes editor, on both apps: where it
 * was first tabled, and that the agenda's mark keeps it (#6478). `null`
 * when there is neither.
 */
export function meetingTabledNote(
  item: MeetingTabledItem,
  fromLabel: string | null,
): string | null {
  const parts = [
    fromLabel,
    item.agenda_item_id ? MINUTES_EDITOR_COPY.tabled.markedOnAgenda : null,
  ].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

/** A vote count as typed: a whole number from 0 to the most a chapter seats. */
export function clampMeetingVote(value: string): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, MEETING_VOTE_MAX);
}

/** The empty row each list's Add button puts at its foot. */
export const BLANK_MINUTES_ROW = {
  decision: (): MeetingDecision => ({ text: "", vote: null }),
  actionItem: (): MeetingActionItem => ({
    text: "",
    owner_user_id: null,
    due_date: null,
  }),
  date: (): MeetingDateItem => ({ date: "", text: "" }),
  tabled: (): MeetingTabledItem => ({
    text: "",
    first_meeting_id: null,
    first_start_time: null,
    times: 1,
  }),
} as const;

/** The editor's words, the same on the web and the phone. */
export const MINUTES_EDITOR_COPY = {
  saving: "Saving…",
  saved: "Saved",
  notSaved: "Not saved",
  save: "Save",
  cancel: "Cancel",
  done: "Done",
  saveFailedTitle: "Couldn't save the minutes",
  loadFailed: "Couldn't load their version",
  loadFailedBody: "Check your connection and try again.",
  savedToast: "Minutes saved",
  discardTitle: "Discard your changes?",
  discardBody: "What you changed in these minutes isn't saved.",
  discard: "Discard",
  keepEditing: "Keep editing",
  /** A draft's line from the officer's own notes, when no note-taker is named. */
  fromYourNotes: "From your notes",
  decision: {
    label: (n: number) => `Decision ${n}`,
    placeholder: "What was decided",
    remove: (n: number) => `Remove decision ${n}`,
    add: "Add a decision",
    addVote: "Add a vote count",
    removeVote: "Remove the count",
    for: "For",
    against: "Against",
    abstain: "Abstaining",
  },
  actionItem: {
    label: (n: number) => `Action item ${n}`,
    placeholder: "What needs doing",
    /** Its context, the description of the task it becomes. */
    details: (n: number) => `Details for action item ${n}`,
    detailsPlaceholder: "Details",
    remove: (n: number) => `Remove action item ${n}`,
    add: "Add an action item",
    who: "Who",
    nobody: "Nobody named",
    due: "Due",
    noDue: "No date",
    addDue: "Add a due date",
    removeDue: "Remove the due date",
  },
  tabled: {
    label: (n: number) => `Tabled item ${n}`,
    placeholder: "What was put off",
    remove: (n: number) => `Remove tabled item ${n}`,
    add: "Table an item",
    fromAgenda: "From the agenda:",
    tableItem: (text: string) => `Table ${text}`,
    /**
     * Under a row the agenda's Tabled mark keeps (#6478), which has no
     * Remove: un-marking it on the agenda is how it comes off.
     */
    markedOnAgenda: "Marked tabled on the agenda",
  },
  date: {
    pick: "Pick a day",
  },
} as const;
