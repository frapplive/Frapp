import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type {
  EventMinutes as EventMinutesData,
  MinutesPeople,
} from "@repo/hooks/event-minutes";
import {
  MEETING_COPY,
  MINUTES_PAGE_COPY,
  minutesTabFromAddress,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { size } from "../theme";
import { ErrorCard } from "../ui/states";
import { PostedReadersChip } from "../minutes/minutes-readers";
import { MinutesNotYet } from "./minutes-not-yet";
import { MinutesTabs, minutesTabsShown } from "./minutes-tabs";
import {
  SuggestedTaskCard,
  type SuggestionChange,
} from "./suggested-task-card";

/**
 * The minutes' place on an event's screen, web's `EventMinutes`
 * (`apps/web/frapp/events/event-minutes.tsx`): one slot under the live card
 * and above the excuses, so each step of 3B adds its state here (#7280,
 * agreed with #7281).
 *
 * Posted minutes draw their tabs (3B2). The phone holds the tab on the
 * screen itself, not in its route: a pushed screen keeps its state while a
 * part is open over it. A Notes row pushes its part (3B4,
 * `minutes-part.tsx`). The reader's own draft draws the same tabs (3B7,
 * #7289), and posted minutes lead with the suggested-task card for whoever
 * may create them. Every other state of the minutes (none yet, someone
 * else's, being drafted) is `MinutesNotYet`'s (3B5, #7281): the row, the
 * start card or the drafting steps.
 *
 * The tab is the screen's (`tab`, `onTab`), so posting a draft can land on
 * Tasks.
 */
export function EventMinutes({
  minutes,
  event,
  people,
  peopleWaiting,
  onOpenPart,
  onUnsavedNotes,
  tab: picked,
  onTab,
  onChangeSuggestion,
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
  /** The tab picked on this screen, or null for the first. */
  tab: MinutesTab | null;
  onTab: (tab: MinutesTab) => void;
  /** A suggested task's Change before creating: the screen opens the form. */
  onChangeSuggestion: (change: SuggestionChange) => void;
}) {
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
  if (minutes.status !== "posted" && minutes.status !== "draft") {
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
    <>
      {minutes.status === "posted" ? (
        // Who can read them, for whoever reads them (#7891).
        <View style={styles.inset}>
          <PostedReadersChip meeting={minutes.meeting} />
        </View>
      ) : null}
      {minutes.status === "posted" ? (
        <SuggestedTaskCard
          meeting={minutes.meeting}
          onChangeFirst={onChangeSuggestion}
        />
      ) : null}
      {minutes.status === "draft" && minutes.editor.stale ? (
        <View style={styles.inset}>
          <ErrorCard
            title={MEETING_COPY.stale}
            retryLabel={MEETING_COPY.loadTheirs}
            onRetry={() => void minutes.editor.loadTheirs()}
          />
        </View>
      ) : null}
      <MinutesTabs
        minutes={minutes}
        people={people}
        peopleWaiting={peopleWaiting}
        tab={tab}
        onTab={onTab}
        onOpenPart={onOpenPart}
      />
    </>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
