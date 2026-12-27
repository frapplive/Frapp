import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  EVENT_TYPES_WORDS,
  useEventTypesSettings,
  type FeatureTab,
} from "@repo/hooks";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color } from "@repo/theme/phone";
import { Group, Row } from "../ui/row";
import { Symbol } from "@repo/ui/phone/symbol";
import { EventTypesScreen } from "./event-types";
import { FeaturePageScreen, type FeatureTabParts } from "./feature-page-screen";

/**
 * Settings › Chapter › Calendar on the phone (3F8, #7450; R12Phones): the
 * same tabs, sections, words and order as web's
 * `apps/web/frapp/settings/calendar-page.tsx`. Events' Tools hold the
 * chapter's event types, new on the phone outside New event.
 */
export function CalendarScreen({
  tab,
  can,
  straight,
}: {
  tab?: string;
  can?: string;
  straight?: boolean;
}) {
  return (
    <FeaturePageScreen
      id="calendar"
      tab={tab}
      can={can}
      straight={straight}
      parts={calendarParts}
    />
  );
}

/** The page's title, which its screens go back to. */
const CALENDAR_TITLE = featurePage("calendar").title;

function calendarParts(tab: FeatureTab): FeatureTabParts {
  if (tab.id !== "events") return {};
  return { tools: <EventTypesRow /> };
}

function EventTypesRow() {
  const open = useShellNav();
  const { query, types } = useEventTypesSettings();
  return (
    <Group>
      <Row
        size="base"
        setting="event-types"
        title={EVENT_TYPES_WORDS.title}
        meta={
          query.data !== undefined
            ? EVENT_TYPES_WORDS.count(types.length)
            : undefined
        }
        trailing={<Symbol name="open" size="small" tint={color.textFaint} />}
        onOpen={() =>
          open(settingsPageRoute({ id: "calendar" }, { view: "event-types" }))
        }
      />
    </Group>
  );
}

/** The chapter's event types, as their own screen (`&view=event-types`). */
export function CalendarEventTypesScreen() {
  return <EventTypesScreen backTo={CALENDAR_TITLE} />;
}
