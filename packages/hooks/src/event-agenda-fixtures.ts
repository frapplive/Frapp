import type { AgendaSuggestion, EventAgendaItem } from "@repo/validation";
import type { EventPage } from "./event-page";

/**
 * For specs only: what web's and the phone's `frapp/events/event-agenda`
 * specs stand in for around the real `useEventAgenda`, the clock, a meeting
 * page, and the reads and the one write it goes through. Each spec keeps
 * its own state (`vi.hoisted`) and hands it in; the mock builders read it
 * when called, so a test may change it. A `vi.mock` factory reaches them
 * with `await import("@repo/hooks/event-agenda-fixtures")`, as it is
 * hoisted above the spec's imports.
 */

/** The clock: before the meeting, which starts at `AGENDA_BEFORE`. */
export const AGENDA_NOW = Date.parse("2026-12-06T18:00:00.000Z");
/** A start still to come. */
export const AGENDA_BEFORE = "2026-12-06T23:48:00.000Z";
/** The meeting's end. */
export const AGENDA_AFTER = "2026-12-07T00:48:00.000Z";
/** A start already past: the agenda's own items lock. */
export const AGENDA_EARLIER = "2026-12-06T17:00:00.000Z";

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * A ready meeting page, editable or not, starting at `start`. `canUpdateEvents`
 * false with `canEdit` is the event's maker without `events:update`.
 */
export function agendaPageFixture(
  canEdit: boolean,
  start = AGENDA_BEFORE,
  canUpdateEvents = canEdit,
): Ready {
  return {
    status: "ready",
    event: {
      id: "e1",
      name: "Chapter",
      start_time: start,
      end_time: AGENDA_AFTER,
    } as unknown as Ready["event"],
    canEdit,
    canUpdateEvents,
  } as Ready;
}

/**
 * `@repo/hooks/use-event-agenda`: the agenda as `state.agenda`, a change
 * landing in `state.changed`, and, where the state keeps one, the editor's
 * `onFailed` in `state.onFailed` for a spec to refuse a save with.
 */
export function agendaEditorMock(state: {
  agenda: EventAgendaItem[];
  changed: EventAgendaItem[] | null;
  onFailed?: ((error: unknown) => void) | null;
}) {
  return {
    useEventListsEditor: (
      _id: string,
      _server: unknown,
      options?: {
        onFailed?: (error: unknown, lost: ReadonlySet<"agenda">) => void;
      },
    ) => {
      const onFailed = options?.onFailed;
      if ("onFailed" in state) {
        state.onFailed = onFailed
          ? (error) => onFailed(error, new Set(["agenda"]))
          : null;
      }
      return {
        agenda: state.agenda,
        attachments: [],
        attachmentsHidden: 0,
        saving: false,
        change: (
          _field: string,
          update: (current: EventAgendaItem[]) => EventAgendaItem[],
        ) => {
          state.changed = update(state.agenda);
        },
        flush: async () => {},
        settle: async () => {},
      };
    },
  };
}

/** `@repo/hooks/chapter-gates`: meetings on as `state.meetingsOn`. */
export function agendaGatesMock(state: { meetingsOn: boolean }) {
  return { useMeetingsOn: () => state.meetingsOn };
}

/** `@repo/hooks/use-agenda-suggestions`: Suggested as `state.suggestions`. */
export function agendaSuggestionsMock(state: {
  suggestions: AgendaSuggestion[];
  add: (...args: never[]) => unknown;
  dismiss: (...args: never[]) => unknown;
}) {
  return {
    useAgendaSuggestions: () => ({
      suggestions: state.suggestions,
      aiAvailable: false,
      loading: false,
      writing: false,
      refreshFailed: false,
      refresh: () => {},
    }),
    useAgendaSuggestionActions: () => ({
      add: state.add,
      dismiss: state.dismiss,
      adding: false,
    }),
  };
}

/** `@repo/hooks/use-members`: only Tess Vaughn has a name. */
export const agendaMembersMock = {
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "u-tess" ? "Tess Vaughn" : null),
  }),
};

/**
 * `@repo/hooks/channel-meeting`'s `useAgendaItems`: a member's own add and
 * removal (#7689), landing in `state.memberAdd` and `state.memberRemove`.
 * Spread it over the real module, which keeps its words.
 */
export function agendaItemsMock(state: {
  memberAdd: (...args: never[]) => unknown;
  memberRemove: (...args: never[]) => unknown;
}) {
  return {
    useAgendaItems: () => ({
      add: { mutate: state.memberAdd, isPending: false },
      remove: { mutate: state.memberRemove, isPending: false },
    }),
  };
}
