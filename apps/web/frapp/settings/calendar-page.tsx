"use client";

import { type FeatureTab, type SettingsPageView } from "@repo/hooks";
import { EVENT_TYPES_WORDS } from "@repo/hooks/event-types-settings";
import { Group } from "@repo/ui/web/group";
import { FeaturePage, type FeatureTabParts } from "./feature-page";
import type { OpenLevel } from "./use-levels";
import { EventTypesRow, EventTypesView } from "./event-types";

/**
 * Settings › Chapter › Calendar (3F8, #7450; R12Chapter, R12Map): two tabs,
 * Events and Tasks, each with its module's switch and Permissions. Events' Tools
 * hold the chapter's event types, moved here from inside New event.
 *
 * The phone's page is `apps/mobile/frapp/settings/calendar-screen.tsx`: the
 * same tabs, sections, words and order.
 */
export function CalendarPage({ view }: { view?: SettingsPageView }) {
  const opened =
    view === "event-types"
      ? { title: EVENT_TYPES_WORDS.title, body: <EventTypesView /> }
      : undefined;
  return <FeaturePage id="calendar" parts={calendarParts} opened={opened} />;
}

function calendarParts(tab: FeatureTab, open: OpenLevel): FeatureTabParts {
  if (tab.id !== "events") return {};
  return {
    tools: (
      <Group>
        <EventTypesRow onOpen={() => open("event-types")} />
      </Group>
    ),
  };
}
