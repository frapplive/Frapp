"use client";

import { useEffect, type ReactNode } from "react";
import type { EventAgenda } from "@repo/hooks/event-agenda";
import {
  EVENT_PAGE_TAB_WORDS,
  eventPageTabAddressValue,
  eventPageTabFromAddress,
  eventPageTabs,
  type EventPageTab,
} from "@repo/hooks/event-page-tabs";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { useAddress } from "../shell/use-address";
import { Tabs } from "@repo/ui/web/segments";
import { useSearchParams } from "@repo/ui/web/page-move";
import { AgendaTabPanel } from "./event-agenda";

const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;

/**
 * What an event's page holds until it has minutes, in one row of tabs
 * (`eventPageTabs`, which the phone's `event-tabs.tsx` reads too): the agenda
 * with New business in it, the notes of a recording this window is taking,
 * and People. The tab is held in the address (`&tab=people`, replaced as it
 * moves) so Back and a shared link keep it. With one tab only there is no
 * row: its content is drawn on its own.
 */
export function EventTabs({
  eventName,
  agenda,
  people,
  recordingNotes,
  onShown,
}: {
  eventName: string;
  agenda: EventAgenda;
  /**
   * Who is invited, or, for whoever takes attendance once check-in opens,
   * the same people to mark in place (Paul, 2026-12-14).
   */
  people: ReactNode;
  /** Notes taken while this window records the meeting (`event-recorder.tsx`). */
  recordingNotes?: ReactNode;
  /** Told which tab is on screen, whenever it changes. */
  onShown?: (tab: EventPageTab) => void;
}) {
  const { replace } = useAddress();
  const params = useSearchParams();
  const tabs = eventPageTabs({
    agenda: agenda.visible,
    notes: !!recordingNotes,
  });
  const content: Record<EventPageTab, ReactNode> = {
    agenda: <AgendaTabPanel agenda={agenda} />,
    notes: recordingNotes,
    people,
  };
  const shown = eventPageTabFromAddress(params.get(TAB_PARAM), tabs);
  useEffect(() => {
    onShown?.(shown);
  }, [shown, onShown]);
  return (
    <div id={EVENT_TABS_ID}>
      {tabs.length === 1 ? (
        content[shown]
      ) : (
        <Tabs<EventPageTab>
          track="event-tabs: event name"
          label={eventName}
          value={shown}
          onChange={(next) =>
            replace({ [TAB_PARAM]: eventPageTabAddressValue(next, tabs) })
          }
          tabs={tabs.map((value) => ({
            value,
            label: EVENT_PAGE_TAB_WORDS[value],
            ...(value === "agenda" && agenda.count > 0
              ? { count: agenda.count }
              : {}),
            content: content[value],
          }))}
        />
      )}
    </div>
  );
}

/** Where Take attendance scrolls to once it has picked People. */
export const EVENT_TABS_ID = "event-tabs";
