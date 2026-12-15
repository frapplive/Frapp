import { MINUTES_TAB_COPY, type MinutesTab } from "@repo/validation";
import { AGENDA_WORDS } from "./event-agenda";

/**
 * An event's page lays everything below its head out as one row of tabs,
 * the same on web and the phone (Paul, 2026-12-14: "Agenda and new business
 * are on every page … maybe that lives above summary notes tasks people").
 * The agenda, New business inside it, is a tab of its own instead of a block
 * under whichever minutes tab is open; the minutes' tabs follow it once there
 * are minutes to read; People is always last, holding who came once the
 * minutes say so, else who is invited.
 *
 * The page opens on Summary when there are minutes, since a member opens a
 * past meeting to read what happened; otherwise on the agenda. The address
 * carries any other tab (`&tab=tasks`), never the one the page opens on, so
 * a shared link stays short.
 */
export type EventPageTab = "agenda" | MinutesTab;

export const EVENT_PAGE_TAB_WORDS: Record<EventPageTab, string> = {
  agenda: AGENDA_WORDS.heading,
  ...MINUTES_TAB_COPY.tabs,
};

const ALL: readonly EventPageTab[] = [
  "agenda",
  "summary",
  "notes",
  "tasks",
  "people",
];

/**
 * The tabs drawn: the agenda while it has anything to show
 * (`EventAgenda.visible`), the minutes' own tabs (`minutesTabsShown`), then
 * People, which the minutes' list ends with when it has one.
 */
export function eventPageTabs(parts: {
  agenda: boolean;
  minutes: readonly MinutesTab[];
}): readonly EventPageTab[] {
  const minutes = parts.minutes.filter((tab) => tab !== "people");
  return [
    ...(parts.agenda ? (["agenda"] as const) : []),
    ...minutes,
    "people",
  ];
}

/** Where the page opens: Summary when there are minutes, else the first. */
export function eventPageDefaultTab(
  tabs: readonly EventPageTab[],
): EventPageTab {
  return tabs.includes("summary") ? "summary" : (tabs[0] ?? "people");
}

/**
 * The tab an address names, when the page shows it; otherwise where the page
 * opens. A stale or mistyped link never lands on an empty page.
 */
export function eventPageTabFromAddress(
  value: string | null | undefined,
  tabs: readonly EventPageTab[],
): EventPageTab {
  return value &&
    (ALL as readonly string[]).includes(value) &&
    tabs.includes(value as EventPageTab)
    ? (value as EventPageTab)
    : eventPageDefaultTab(tabs);
}

/** What the address carries for a tab: nothing for where the page opens. */
export function eventPageTabAddressValue(
  tab: EventPageTab,
  tabs: readonly EventPageTab[],
): string | null {
  return tab === eventPageDefaultTab(tabs) ? null : tab;
}
