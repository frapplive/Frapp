import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type {
  EventMinutes as EventMinutesData,
  MinutesPeople,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_PAGE_COPY,
  minutesTabFromAddress,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { size } from "../theme";
import { ErrorCard } from "../ui/states";
import { MinutesNotYet } from "./minutes-not-yet";
import { MinutesTabs, minutesTabsShown } from "./minutes-tabs";

/**
 * The minutes' place on an event's screen, web's `EventMinutes`
 * (`apps/web/frapp/events/event-minutes.tsx`): one slot under the live card
 * and above the excuses, so each step of 3B adds its state here (#7280,
 * agreed with #7281).
 *
 * Posted minutes draw their tabs (3B2). The phone holds the tab on the
 * screen itself, not in its route: a pushed screen keeps its state while a
 * part is open over it. A Notes row pushes its part (3B4,
 * `minutes-part.tsx`). Every other state of the minutes (none yet, a
 * draft, being written) is `MinutesNotYet`'s (3B5, #7281): the row, the
 * start card or the drafting steps.
 */
export function EventMinutes({
  minutes,
  event,
  people,
  peopleWaiting,
  onOpenPart,
  onUnsavedNotes,
}: {
  minutes: EventMinutesData;
  /** What People draws while the taker's roster is on its way, or failed. */
  peopleWaiting: ReactNode;
  /** The People tab's (`useMinutesPeople`), once the minutes are posted. */
  people: MinutesPeople | null;
  /** The event, for the start card's minutes and their day. */
  event: { id: string; name: string; start: string };
  onOpenPart: (part: MinutesPart) => void;
  onUnsavedNotes?: (unsaved: boolean) => void;
}) {
  const [picked, setPicked] = useState<MinutesTab | null>(null);
  if (minutes.status === "error") {
    return (
      <View style={styles.inset}>
        <ErrorCard
          title={MINUTES_PAGE_COPY.cantLoad}
          error={minutes.error}
          retrying={minutes.retrying}
          onRetry={minutes.retry}
        />
      </View>
    );
  }
  if (minutes.status !== "posted") {
    return (
      <MinutesNotYet
        eventId={event.id}
        eventName={event.name}
        eventStart={event.start}
        onUnsavedNotes={onUnsavedNotes}
      />
    );
  }
  const tab = minutesTabFromAddress(
    picked,
    minutesTabsShown(minutes.tabs, people),
  );
  if (!tab) return null;
  return (
    <MinutesTabs
      minutes={minutes}
      people={people}
      peopleWaiting={peopleWaiting}
      tab={tab}
      onTab={setPicked}
      onOpenPart={onOpenPart}
    />
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
