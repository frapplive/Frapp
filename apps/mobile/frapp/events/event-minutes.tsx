import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { EventMinutes as EventMinutesData } from "@repo/hooks/event-minutes";
import {
  MINUTES_PAGE_COPY,
  minutesTabFromAddress,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { size } from "../theme";
import { ErrorCard } from "../ui/states";
import { MinutesTabs } from "./minutes-tabs";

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
 * draft, being written) draws nothing here until 3B5 (#7281) gives it its
 * row.
 */
export function EventMinutes({
  minutes,
  onOpenPart,
}: {
  minutes: EventMinutesData;
  onOpenPart: (part: MinutesPart) => void;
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
  if (minutes.status !== "posted") return null;
  const tab = minutesTabFromAddress(picked, minutes.tabs);
  if (!tab) return null;
  return (
    <MinutesTabs
      minutes={minutes}
      tab={tab}
      onTab={setPicked}
      onOpenPart={onOpenPart}
    />
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
