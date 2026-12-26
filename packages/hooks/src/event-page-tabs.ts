import { AGENDA_WORDS } from "./event-agenda";
import { EVENT_PAGE_WORDS } from "./event-page";

/**
 * What an event's page holds under its ticket until it has minutes, as one
 * row of tabs, the same on web and the phone (Paul, 2026-12-14): the agenda,
 * the notes of a recording while one is being taken, and who is invited. Once
 * there are minutes the page is theirs, and the agenda and People open on
 * pages of their own off its rows (`minutesPageRows`).
 *
 * The address carries any tab but the one the page opens on
 * (`&tab=people`), so a shared link stays short.
 */
export type EventPageTab = "agenda" | "notes" | "people";

export const EVENT_PAGE_TAB_WORDS: Record<EventPageTab, string> = {
  agenda: AGENDA_WORDS.heading,
  notes: "Notes",
  people: EVENT_PAGE_WORDS.people,
};

/** The tabs drawn: the agenda while it has anything to show, People always. */
export function eventPageTabs(parts: {
  agenda: boolean;
  /** This device is taking the notes of a recording of it. */
  notes: boolean;
}): readonly EventPageTab[] {
  return [
    ...(parts.agenda ? (["agenda"] as const) : []),
    ...(parts.notes ? (["notes"] as const) : []),
    "people",
  ];
}

/**
 * The tab an address names, when the page shows it; otherwise the first,
 * where the page opens. A stale or mistyped link never lands on an empty
 * page.
 */
export function eventPageTabFromAddress(
  value: string | null | undefined,
  tabs: readonly EventPageTab[],
): EventPageTab {
  return tabs.find((tab) => tab === value) ?? tabs[0] ?? "people";
}

/** What the address carries for a tab: nothing for where the page opens. */
export function eventPageTabAddressValue(
  tab: EventPageTab,
  tabs: readonly EventPageTab[],
): string | null {
  return tab === tabs[0] ? null : tab;
}
