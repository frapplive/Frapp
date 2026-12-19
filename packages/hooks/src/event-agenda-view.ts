import type {
  AgendaMenuEntry,
  AgendaRowView,
  AgendaSuggestionView,
  EventAgenda,
} from "./event-agenda";
import { useEventAgenda } from "./event-agenda";
import type { EventPage } from "./event-page";

/**
 * What a meeting's agenda does above its drawing on the event page, for
 * web's and the phone's `frapp/events/event-agenda.tsx`: the agenda for this
 * editor, the counts its headers show, how a drag or a step moves a row, its
 * menu, and whether Suggested shows. Each platform draws them its own way.
 */

type Ready = Extract<EventPage, { status: "ready" }>;

/**
 * The page's agenda. A lapsed chapter (`hold`, the paid write hold's reason,
 * or null) reads it but gets no controls whose writes would only be refused,
 * as the page's Edit is held. `onProblem` is each platform's toast.
 */
export function useEventAgendaOnPage(
  page: Ready,
  hold: string | null,
  onProblem: (title: string, detail?: string) => void,
): EventAgenda {
  return useEventAgenda(page, {
    canEdit: page.canEdit && !hold,
    // Suggested's routes take `events:update`, which the event's maker may
    // not hold though they edit it (Paul, 2026-12-16).
    canSuggest: page.canUpdateEvents && !hold,
    // Whoever reads the event may add to its agenda (#7689).
    canAdd: !hold,
    onProblem,
  });
}

/** "Agenda N": checked off of all once the meeting runs, else how many. */
export function agendaHeadingCount(
  agenda: EventAgenda,
): string | number | undefined {
  return agenda.progress ?? (agenda.count > 0 ? agenda.count : undefined);
}

/** New business's count, none while it is empty. */
export function agendaNewBusinessCount(
  newBusiness: readonly AgendaRowView[],
): number | undefined {
  return newBusiness.length > 0 ? newBusiness.length : undefined;
}

/** How one part's rows move: a drag onto another row, or a keyed step. */
export function agendaPartMoves(
  agenda: EventAgenda,
  rows: readonly AgendaRowView[],
): {
  onMove: (from: number, to: number) => void;
  onStep: (
    index: number,
    direction: Parameters<EventAgenda["step"]>[1],
  ) => ReturnType<EventAgenda["step"]> | null;
} {
  return {
    onMove: (from, to) => {
      const moved = rows[from]?.item.id;
      const onto = rows[to]?.item.id;
      if (moved && onto) agenda.move(moved, onto);
    },
    onStep: (index, direction) => {
      const id = rows[index]?.item.id;
      return id ? agenda.step(id, direction) : null;
    },
  };
}

type AgendaMenuItem = Exclude<AgendaMenuEntry, "separator">;

/**
 * A row's menu with each platform's symbol for each entry. `afterSelect`
 * runs once an entry has done its work (the phone says Indent and Outdent
 * aloud for a screen reader).
 */
export function agendaMenu<Icon>(
  agenda: EventAgenda,
  row: AgendaRowView,
  icons: Record<AgendaMenuItem["key"], Icon>,
  afterSelect?: (entry: AgendaMenuItem) => void,
): (
  | "separator"
  | {
      label: string;
      icon: Icon;
      danger: boolean | undefined;
      disabled: boolean;
      onSelect: () => void;
    }
)[] {
  return agenda.menuFor(row).map((entry) =>
    entry === "separator"
      ? "separator"
      : {
          label: entry.label,
          track: "event-agenda-view: entry label",
          icon: icons[entry.key],
          danger: entry.danger,
          disabled: entry.disabled,
          onSelect: afterSelect
            ? () => {
                entry.onSelect();
                afterSelect(entry);
              }
            : entry.onSelect,
        },
  );
}

/** Suggested, or `null` when there is nothing to suggest or say about it. */
export function agendaSuggestionsShown(
  agenda: EventAgenda,
): NonNullable<EventAgenda["suggestions"]> | null {
  const list = agenda.suggestions;
  if (!list || (list.rows.length === 0 && !list.writing && !list.failed)) {
    return null;
  }
  return list;
}

/** A Suggested row's words and where it came from, as the sortable row takes them. */
export function agendaSuggestionRow({
  suggestion,
  source,
}: AgendaSuggestionView): {
  key: string;
  label: string;
  title: string;
  meta: string | undefined;
} {
  return {
    key: suggestion.id,
    label: suggestion.text,
    title: suggestion.text,
    meta: source ?? undefined,
  };
}
