import { type ReactNode, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import type { EventAgenda } from "@repo/hooks/event-agenda";
import {
  EVENT_PAGE_TAB_WORDS,
  eventPageTabFromAddress,
  eventPageTabs,
  type EventPageTab,
} from "@repo/hooks/event-page-tabs";
import { space } from "@repo/theme/phone";
import { ViewSections } from "@repo/ui/phone/view-word";
import { AgendaTabPanel } from "./event-agenda";

/**
 * What an event's page holds until it has minutes, web's `EventTabs`
 * (`apps/web/frapp/events/event-tabs.tsx`; `eventPageTabs`): the agenda with
 * New business in it, the notes of a recording this phone is taking, and
 * People. The phone holds the tab on the screen itself, not in its route.
 * With one tab only there is no row: its content is drawn on its own.
 */
export function EventTabs({
  eventName,
  agenda,
  people,
  recordingNotes,
  tab: picked,
  onTab,
  onShown,
}: {
  eventName: string;
  agenda: EventAgenda;
  /**
   * Who is invited, or, for whoever takes attendance once check-in opens,
   * the same people to mark in place (Paul, 2026-12-14).
   */
  people: ReactNode;
  /** Notes taken while this phone records the meeting (`event-recorder.tsx`). */
  recordingNotes?: ReactNode;
  /** The tab picked on this screen, or null for where it opens. */
  tab: EventPageTab | null;
  onTab: (tab: EventPageTab) => void;
  /**
   * Told which tab is on screen, whenever it changes: the one picked, the
   * first when none was, or the only one when no tabs are drawn.
   */
  onShown?: (tab: EventPageTab | null) => void;
}) {
  const tabs = eventPageTabs({
    agenda: agenda.visible,
    notes: !!recordingNotes,
  });
  const content: Record<EventPageTab, ReactNode> = {
    agenda: <AgendaTabPanel agenda={agenda} />,
    notes: recordingNotes,
    people,
  };
  const shown = eventPageTabFromAddress(picked, tabs);
  useEffect(() => {
    onShown?.(shown);
  }, [shown, onShown]);
  const panel = (tab: EventPageTab) => (
    <View style={styles.tab}>{content[tab]}</View>
  );
  if (tabs.length === 1) return panel(shown);
  return (
    <ViewSections<EventPageTab>
      track="event-tabs: event name"
      label={eventName}
      value={shown}
      onChange={onTab}
      sections={tabs.map((tab) => ({
        value: tab,
        label: EVENT_PAGE_TAB_WORDS[tab],
        ...(tab === "agenda" && agenda.count > 0
          ? { count: agenda.count }
          : {}),
        content: panel(tab),
      }))}
    />
  );
}

const styles = StyleSheet.create({
  tab: { gap: space[5] },
});
