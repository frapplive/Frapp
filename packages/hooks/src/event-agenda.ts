"use client";

import { useState } from "react";
import { codeOf, randomClientId } from "@repo/api-sdk";
import {
  addAgendaItem,
  AGENDA_LOCKED_COPY,
  AGENDA_NEW_BUSINESS_EMPTY_COPY,
  AGENDA_STALE_COPY,
  AGENDA_SUGGESTION_COPY,
  AGENDA_TABLED_COPY,
  agendaCheckOffOpen,
  agendaFromMinutesLabel,
  agendaOutlineRows,
  agendaProblem,
  agendaProgressLabel,
  agendaTabledFromLabel,
  canIndentAgendaItem,
  canOutdentAgendaItem,
  EVENT_AGENDA_MAX,
  indentAgendaItem,
  moveAgendaItem,
  normalizeAgendaText,
  outdentAgendaItem,
  readAgendaRevision,
  readEventAgenda,
  readFrappLinks,
  removeAgendaItem,
  SORTABLE_WORDS,
  stepAgendaItem,
  toggleAgendaItem,
  toggleAgendaTabled,
  type AgendaSuggestion,
  type EventAgendaItem,
  type EventAgendaSection,
} from "@repo/validation";
import type { EventPage } from "./event-page";
import { useMeetingsOn } from "./chapter-gates";
import {
  useAgendaSuggestionActions,
  useAgendaSuggestions,
} from "./use-agenda-suggestions";
import { useEventListsEditor } from "./use-event-agenda";
import { useMemberDisplayNames } from "./use-members";
import { useNow } from "./use-now";
import { useViewerUserId } from "./use-user";

/**
 * The agenda on an event's page in the new look (cutover 3B9, #7283;
 * R15Meetings' "Adding to the agenda" and "The agenda on the phone",
 * R7Phones 5): the numbered items with where each came from, "Add an item"
 * as the list's last row, New business once the chapter keeps minutes, and
 * Suggested under it. Both apps draw what {@link useEventAgenda} answers, in
 * the same order and these words, so they can't drift.
 *
 * Everyone who sees the event reads the agenda. Whoever holds
 * `events:update` also adds, orders and removes items until the meeting
 * starts, then checks them off or marks them tabled (#6482); New business
 * stays open all meeting. Saves go through {@link useEventListsEditor},
 * which carries the agenda's revision and replays this editor's changes
 * when another officer saved first (#6799), so neither loses an item.
 */
export const AGENDA_WORDS = {
  heading: "Agenda",
  newBusiness: "New business",
  newBusinessEmpty: AGENDA_NEW_BUSINESS_EMPTY_COPY,
  add: "Add an item",
  addLabel: "Add an agenda item",
  addNewBusinessLabel: "Add a New business item",
  /** The phone's fold: the first rows, then the rest on a press. */
  showAll: (count: number) => `Show all ${count}`,
  showFewer: "Show fewer",
  addedBy: (name: string) => `Added by ${name}`,
  you: "you",
  full: `An agenda holds ${EVENT_AGENDA_MAX} items.`,
  addFailed: "Couldn't add that item",
  saveFailed: "Couldn't save the agenda. Your last change was undone.",
  stale: AGENDA_STALE_COPY,
  locked: AGENDA_LOCKED_COPY,
  done: "Done",
  tabled: AGENDA_TABLED_COPY.badge,
  markTabled: AGENDA_TABLED_COPY.mark,
  unmarkTabled: AGENDA_TABLED_COPY.unmark,
  indent: "Indent",
  outdent: "Outdent",
  remove: "Remove",
  more: (text: string) => `More for "${text}"`,
  indented: (text: string) => `${text}, indented under the item above`,
  outdented: (text: string) => `${text}, moved back out a level`,
  suggested: AGENDA_SUGGESTION_COPY.heading,
  suggestAgain: AGENDA_SUGGESTION_COPY.refresh,
  suggestAdd: AGENDA_SUGGESTION_COPY.add,
  suggestDismiss: AGENDA_SUGGESTION_COPY.dismiss,
  suggestAddLabel: AGENDA_SUGGESTION_COPY.addLabel,
  suggestDismissLabel: AGENDA_SUGGESTION_COPY.dismissLabel,
  suggestWriting: AGENDA_SUGGESTION_COPY.writing,
  suggestFailed: AGENDA_SUGGESTION_COPY.refreshFailed,
  suggestAddFailed: AGENDA_SUGGESTION_COPY.addFailed,
  suggestDismissFailed: AGENDA_SUGGESTION_COPY.dismissFailed,
  suggestFull: AGENDA_SUGGESTION_COPY.full(EVENT_AGENDA_MAX),
} as const;

/** How many of the agenda's own rows the phone shows before "Show all N". */
export const AGENDA_PHONE_FOLD = 5;

/** One agenda row as both apps draw it. */
export interface AgendaRowView {
  item: EventAgendaItem;
  depth: 0 | 1;
  /** "1", "a": the outline's marker, drawn where a member has no checkbox. */
  marker: string;
  /** "Tabled from Sunday, November 29", "Added by Tess Vaughn", or null. */
  source: string | null;
  canIndent: boolean;
  canOutdent: boolean;
}

/** One Suggested row. */
export interface AgendaSuggestionView {
  suggestion: AgendaSuggestion;
  /** Where it came from, or why it is offered. */
  source: string | null;
}

/**
 * The line under an item that says where it came from: tabled at an earlier
 * meeting first (it says more), else who added it, "you" for the viewer.
 * An item from before `added_by`, or added by someone the roster can't
 * name, has none.
 */
export function agendaSourceLine(
  item: Pick<EventAgendaItem, "tabled_from" | "added_by">,
  viewerId: string | null | undefined,
  nameFor: (userId: string) => string | null,
  now: Date = new Date(),
): string | null {
  if (item.tabled_from) return agendaTabledFromLabel(item.tabled_from, now);
  if (!item.added_by) return null;
  // Someone no longer in the chapter (or not named yet) gets no line,
  // rather than "Added by" an id.
  const name =
    item.added_by === viewerId ? AGENDA_WORDS.you : nameFor(item.added_by);
  return name ? AGENDA_WORDS.addedBy(name) : null;
}

/** A Suggested row's line: where a tabled or sent-on matter came from, or the model's reason. */
export function agendaSuggestionSource(
  row: AgendaSuggestion,
  now: Date = new Date(),
): string | null {
  if (row.tabled_from) return agendaTabledFromLabel(row.tabled_from, now);
  if (row.from_minutes) return agendaFromMinutesLabel(row.from_minutes, now);
  return row.reason?.trim() || null;
}

/** What a refused agenda save says: who else saved, a started meeting, or plain. */
export function agendaSaveProblem(error: unknown): string {
  switch (codeOf(error)) {
    case "event.agenda_stale":
      return AGENDA_WORDS.stale;
    case "event.agenda_locked":
      return AGENDA_WORDS.locked;
    default:
      return AGENDA_WORDS.saveFailed;
  }
}

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * Everything one event's agenda draws for this viewer, and every change it
 * offers. `canEdit` is the page's Edit (`events:update`) after the app's own
 * paid-write hold, since a lapsed chapter's writes are only refused.
 * `onProblem` is told what to say when a change can't be made or a save is
 * refused (the app shows it as a toast).
 */
export function useEventAgenda(
  page: Ready,
  {
    canEdit,
    onProblem,
  }: { canEdit: boolean; onProblem: (title: string, detail?: string) => void },
) {
  const event = page.event as Ready["event"] & {
    agenda?: unknown;
    attachments?: unknown;
    agenda_revision?: unknown;
  };
  const now = new Date(useNow());
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const meetingsOn = useMeetingsOn();
  const editor = useEventListsEditor(
    event.id,
    {
      agenda: readEventAgenda(event.agenda),
      attachments: readFrappLinks(event.attachments),
      agendaRevision: readAgendaRevision(event.agenda_revision),
      stored: event,
    },
    { onFailed: (error) => onProblem(agendaSaveProblem(error)) },
  );
  // While a suggestion's Add is out the agenda's controls wait: the server
  // is writing the list, and an edit now would send the copy without it.
  const [adding, setAdding] = useState(false);

  const agenda = editor.agenda;
  const started = agendaCheckOffOpen(event.start_time, now);
  const ended =
    typeof event.end_time === "string" && Date.parse(event.end_time) <= +now;
  // The agenda's own items: added, ordered and removed until the start.
  const reshape = canEdit && !started;
  const full = agenda.length >= EVENT_AGENDA_MAX;
  const rowsOf = (section: EventAgendaSection): AgendaRowView[] =>
    agendaOutlineRows(agenda, section).map(({ item, depth, marker }) => {
      const open = section === "new_business" ? canEdit : reshape;
      return {
        item,
        depth,
        marker,
        source: agendaSourceLine(item, viewerId, nameFor, now),
        canIndent: open && canIndentAgendaItem(agenda, item.id),
        canOutdent: open && canOutdentAgendaItem(agenda, item.id),
      };
    });
  const own = rowsOf("agenda");
  const newBusiness = rowsOf("new_business");
  const showNewBusiness = newBusiness.length > 0 || (canEdit && meetingsOn);
  // Suggestions add to the agenda's own items, so they go once it locks;
  // they draw on earlier minutes, so they wait for minutes to be on.
  const suggesting = canEdit && meetingsOn && !started && !ended;
  const suggestions = useAgendaSuggestions(event.id, { enabled: suggesting });
  const suggestionActions = useAgendaSuggestionActions(event.id, {
    flushAgenda: editor.settle,
  });
  const [busySuggestion, setBusySuggestion] = useState<string | null>(null);

  const change = (update: (current: EventAgendaItem[]) => EventAgendaItem[]) =>
    editor.change("agenda", update);

  /** Adds a line to a part; false when it wasn't taken, so the field keeps it. */
  function add(text: string, section: EventAgendaSection): boolean {
    const clean = normalizeAgendaText(text);
    if (!clean) return false;
    const problem = agendaProblem([...agenda, { text: clean }]);
    if (problem) {
      onProblem(AGENDA_WORDS.addFailed, problem);
      return false;
    }
    const id = randomClientId();
    change((current) => addAgendaItem(current, clean, section, id));
    return true;
  }

  async function actOnSuggestion(id: string, action: "add" | "dismiss") {
    setBusySuggestion(id);
    if (action === "add") setAdding(true);
    try {
      await suggestionActions[action](id);
    } catch {
      onProblem(
        action === "add"
          ? AGENDA_WORDS.suggestAddFailed
          : AGENDA_WORDS.suggestDismissFailed,
      );
    } finally {
      setBusySuggestion(null);
      if (action === "add") setAdding(false);
    }
  }

  // Nothing to show: a member with an empty agenda, or an editor once the
  // meeting has started with nothing on it and no New business to open.
  const visible =
    agenda.length > 0 || reshape || (canEdit && showNewBusiness);

  return {
    visible,
    /** "4", the count beside the heading. */
    count: agenda.length,
    /** "2 of 4 done · 1 tabled", once the meeting has started. */
    progress:
      started && agenda.length > 0 ? agendaProgressLabel(agenda) : null,
    canEdit,
    /** Add, order and remove the agenda's own items. */
    reshape,
    /** Check off and mark tabled: an editor, once the meeting started. */
    checking: canEdit && started,
    /** The controls show but wait (a suggestion is being added). */
    waiting: adding,
    full,
    own,
    newBusiness: showNewBusiness ? newBusiness : null,
    suggestions: suggesting
      ? {
          rows: suggestions.suggestions.map(
            (suggestion): AgendaSuggestionView => ({
              suggestion,
              source: agendaSuggestionSource(suggestion, now),
            }),
          ),
          writing: suggestions.writing,
          failed: suggestions.refreshFailed && !suggestions.writing,
          canRefresh: suggestions.aiAvailable && !suggestions.writing,
          refresh: suggestions.refresh,
          busy: busySuggestion,
          add: (id: string) => void actOnSuggestion(id, "add"),
          dismiss: (id: string) => void actOnSuggestion(id, "dismiss"),
        }
      : null,
    add,
    remove: (id: string) => change((current) => removeAgendaItem(current, id)),
    indent: (id: string) => change((current) => indentAgendaItem(current, id)),
    outdent: (id: string) =>
      change((current) => outdentAgendaItem(current, id)),
    /** Sets the check to what the row will show (#6483: a replay never undoes it). */
    setDone: (id: string, done: boolean) =>
      change((current) => toggleAgendaItem(current, id, done)),
    setTabled: (id: string, tabled: boolean) =>
      change((current) => toggleAgendaTabled(current, id, tabled)),
    /** A drop: the item onto another's place in its part, by id. */
    move: (id: string, ontoId: string) =>
      change((current) => moveAgendaItem(current, id, ontoId)),
    /**
     * One step up or down its part (the keyboard's arrows, a screen
     * reader's Move up and Move down). Answers where the row lands, said
     * as `SORTABLE_WORDS.movedTo`.
     */
    step: (id: string, direction: "up" | "down"): string | null => {
      const item = agenda.find((entry) => entry.id === id);
      change((current) => stepAgendaItem(current, id, direction));
      if (!item) return null;
      const after = agendaOutlineRows(
        stepAgendaItem(agenda, id, direction),
        item.section === "new_business" ? "new_business" : "agenda",
      );
      const at = after.findIndex((row) => row.item.id === id);
      return SORTABLE_WORDS.movedTo(item.text, at + 1, after.length);
    },
  };
}

export type EventAgenda = ReturnType<typeof useEventAgenda>;
