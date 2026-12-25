import { type ReactNode, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import type { EventAgenda } from "@repo/hooks/event-agenda";
import type {
  EventMinutes as EventMinutesData,
  MinutesPeople,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_TAB_WORDS,
  eventPageTabFromAddress,
  eventPageTabs,
  type EventPageTab,
} from "@repo/hooks/event-page-tabs";
import { MINUTES_TABS, type MinutesPart } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { type SegmentOption } from "../ui/segments";
import { AgendaTabPanel } from "./event-agenda";
import { ViewSections } from "../ui/view-word";
import { minutesTabPanels } from "./minutes-tabs";

/**
 * Everything under an event's head in one row of tabs, web's `EventTabs`
 * (`apps/web/frapp/events/event-tabs.tsx`; `eventPageTabs`): the agenda
 * with New business in it, the minutes' Summary, Notes and Tasks once there
 * are minutes to read (`minutes-tabs.tsx`), and People. The phone holds the
 * tab on the screen itself, not in its route: a pushed screen keeps its
 * state while a part is open over it, and posting a draft can land on
 * Tasks. With one tab only there is no row: its content is drawn on its own.
 */
export function EventTabs({
  eventName,
  agenda,
  minutes,
  minutesPeople,
  people,
  marking,
  recordingNotes,
  tab: picked,
  onTab,
  onShown,
  onOpenPart,
}: {
  eventName: string;
  agenda: EventAgenda;
  minutes: EventMinutesData;
  /** The minutes' People (`useMinutesPeople`), once they say who came. */
  minutesPeople: MinutesPeople | null;
  /** The event's own people: People before the minutes say who came. */
  people: ReactNode;
  /**
   * For whoever takes the attendance, once check-in opens: People is where
   * they mark it, in place of either list (Paul, 2026-12-14).
   */
  marking?: ReactNode;
  /**
   * Notes taken while this phone records the meeting (`event-recorder.tsx`):
   * Notes is a tab while it records, with them first (Paul, 2026-12-15).
   */
  recordingNotes?: ReactNode;
  /** The tab picked on this screen, or null for where it opens. */
  tab: EventPageTab | null;
  onTab: (tab: EventPageTab) => void;
  /**
   * Told which tab is on screen, whenever it changes: the one picked, the
   * first when none was, or the only one when no tabs are drawn.
   */
  onShown?: (tab: EventPageTab | null) => void;
  onOpenPart: (part: MinutesPart) => void;
}) {
  const panels =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutesTabPanels({
          minutes,
          people: minutesPeople,
          onOpenPart,
        })
      : null;
  const minutesTabs = panels?.tabs ?? [];
  const tabs = eventPageTabs({
    agenda: agenda.visible,
    minutes:
      recordingNotes && !minutesTabs.includes("notes")
        ? MINUTES_TABS.filter(
            (tab) => tab === "notes" || minutesTabs.includes(tab),
          )
        : minutesTabs,
  });
  const entries = tabs.map(
    (value): SegmentOption<EventPageTab> & { content: ReactNode } => {
      if (value === "agenda") {
        return {
          value,
          label: EVENT_PAGE_TAB_WORDS.agenda,
          ...(agenda.count > 0 ? { count: agenda.count } : {}),
          content: (
            <View style={styles.tab}>
              <AgendaTabPanel agenda={agenda} />
            </View>
          ),
        };
      }
      if (value === "people" && marking) {
        return {
          value,
          label: EVENT_PAGE_TAB_WORDS.people,
          content: <View style={styles.tab}>{marking}</View>,
        };
      }
      const minutesEntry = panels?.entries.find(
        (entry) => entry.value === value,
      );
      if (value === "notes" && recordingNotes) {
        return {
          value,
          label: EVENT_PAGE_TAB_WORDS.notes,
          content: (
            <View style={styles.tab}>
              {recordingNotes}
              {minutesEntry?.content}
            </View>
          ),
        };
      }
      return (
        minutesEntry ?? {
          value,
          label: EVENT_PAGE_TAB_WORDS[value],
          content: <View style={styles.tab}>{people}</View>,
        }
      );
    },
  );
  const shown =
    entries.length === 1
      ? (entries[0]?.value ?? null)
      : eventPageTabFromAddress(picked, tabs);
  useEffect(() => {
    onShown?.(shown);
  }, [shown, onShown]);
  if (entries.length === 1) return <>{entries[0]?.content}</>;
  return (
    <ViewSections<EventPageTab>
      track="event-tabs: event name"
      label={eventName}
      value={shown}
      onChange={onTab}
      sections={entries}
    />
  );
}

const styles = StyleSheet.create({
  tab: { gap: space[5] },
});
