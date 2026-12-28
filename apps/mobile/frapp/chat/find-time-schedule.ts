import { useRouter } from "expo-router";
import { handFindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { MAKE_FIND_TIME_EVENT_FAILED } from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { failureLine } from "@repo/hooks/error-copy";
import { useMakeFindTimeEvent } from "@repo/hooks/use-find-time-schedule";
import { asRoute } from "@/lib/href";
import { scheduleEventPath } from "../shell/places";
import { errorToast } from "@repo/ui/phone/toast";
import type { ScreenChannel } from "./screen-channel";

/**
 * A Find a time card's Make the event on the phone (#7590): New event pushed
 * over the conversation, filled in from the card, the time pressed and the
 * people in the conversation (`useMakeFindTimeEvent`), as web's opens it in
 * the side pane. The address carries its key (`?schedule=`); the template and
 * the link ride beside it (`handFindTimeSchedule`), as a posted meeting's name
 * does; `/event-new` draws it (`ScheduledNewEventScreen`).
 */
export function useOpenFindTimeSchedule(
  channel: ScreenChannel,
  readerIds: readonly string[] | null,
): (message: ChatMessage, optionId: string) => void {
  const router = useRouter();
  return useMakeFindTimeEvent({
    channel,
    readerIds,
    open: (schedule) => {
      handFindTimeSchedule(schedule);
      router.push(asRoute(scheduleEventPath(schedule.template.key)));
    },
    failed: (error) =>
      errorToast({ line: failureLine(error, MAKE_FIND_TIME_EVENT_FAILED) }),
  });
}
