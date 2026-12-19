"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import type { EventAgenda } from "@repo/hooks/event-agenda";
import type {
  EventMinutes as EventMinutesData,
  MinutesPeople,
  MinutesTaskRow,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_TAB_WORDS,
  eventPageTabAddressValue,
  eventPageTabFromAddress,
  eventPageTabs,
  type EventPageTab,
} from "@repo/hooks/event-page-tabs";
import { WEB_ADDRESS_PARAMS } from "@repo/validation";
import { pushAddress, replaceAddress } from "@/lib/address/address";
import { Tabs, type SegmentOption } from "../ui/segments";
import { AgendaTabPanel } from "./event-agenda";
import { minutesTabPanels } from "./minutes-tabs";

const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;
const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

/**
 * Everything under an event's head, in one row of tabs (`eventPageTabs`,
 * `@repo/hooks/event-page-tabs`, which the phone's `event-tabs.tsx` reads
 * too): the agenda with New business in it, the minutes' Summary, Notes and
 * Tasks once there are minutes to read (`minutes-tabs.tsx`), and People.
 * The tab is held in the address (`&tab=tasks`, replaced as it moves) so
 * Back and a shared link keep it; a Notes row pushes its part
 * (`&part=announcements`), which `events-place.tsx` opens on its own page.
 * With one tab only there is no row: its content is drawn on its own.
 */
export function EventTabs({
  eventName,
  agenda,
  minutes,
  minutesPeople,
  people,
  marking,
  onMakeTask,
}: {
  eventName: string;
  agenda: EventAgenda;
  minutes: EventMinutesData;
  /** The minutes' People (`useMinutesPeople`), once they say who came. */
  minutesPeople: MinutesPeople | null;
  /** A Not tasks row's Make a task (#6062): the page opens the form. */
  onMakeTask: (row: MinutesTaskRow) => void;
  /** The event's own people: People before the minutes say who came. */
  people: ReactNode;
  /**
   * For whoever takes the attendance, once check-in opens: People is where
   * they mark it, in place of either list (Paul, 2026-12-14).
   */
  marking?: ReactNode;
}) {
  const params = useSearchParams();
  const panels =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutesTabPanels({
          minutes,
          people: minutesPeople,
          onOpenPart: (part) => pushAddress({ [PART_PARAM]: part }),
          onMakeTask,
        })
      : null;
  const tabs = eventPageTabs({
    agenda: agenda.visible,
    minutes: panels?.tabs ?? [],
  });
  const entries = tabs.map(
    (value): SegmentOption<EventPageTab> & { content: ReactNode } => {
      if (value === "agenda") {
        return {
          value,
          label: EVENT_PAGE_TAB_WORDS.agenda,
          ...(agenda.count > 0 ? { count: agenda.count } : {}),
          content: <AgendaTabPanel agenda={agenda} />,
        };
      }
      if (value === "people" && marking) {
        return { value, label: EVENT_PAGE_TAB_WORDS.people, content: marking };
      }
      const minutesEntry = panels?.entries.find(
        (entry) => entry.value === value,
      );
      return (
        minutesEntry ?? {
          value,
          label: EVENT_PAGE_TAB_WORDS[value],
          content: people,
        }
      );
    },
  );
  if (entries.length === 1) {
    return <div id={EVENT_TABS_ID}>{entries[0]?.content}</div>;
  }
  return (
    <div id={EVENT_TABS_ID}>
      <Tabs<EventPageTab>
        track="event-tabs: event name"
        label={eventName}
        value={eventPageTabFromAddress(params.get(TAB_PARAM), tabs)}
        onChange={(next) =>
          replaceAddress({ [TAB_PARAM]: eventPageTabAddressValue(next, tabs) })
        }
        tabs={entries}
      />
    </div>
  );
}

/** Where Take attendance scrolls to once it has picked People. */
export const EVENT_TABS_ID = "event-tabs";
