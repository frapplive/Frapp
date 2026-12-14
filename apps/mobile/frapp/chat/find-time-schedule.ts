import { useCallback } from "react";
import { useRouter } from "expo-router";
import {
  findTimeSchedule,
  handFindTimeSchedule,
} from "@repo/chat-core/find-time-schedule";
import type { ChatMessage } from "@repo/chat-core/types";
import { asRoute } from "@/lib/href";
import { scheduleEventPath } from "../shell/places";

/**
 * A Find a time card's Schedule on the phone (#7590): New event pushed over
 * the conversation, filled in from the card and the time pressed
 * (`findTimeSchedule`), as web's opens it in the side pane. The address
 * carries the Schedule's key (`?schedule=`); the template and the link ride
 * beside it (`handFindTimeSchedule`), as a posted meeting's name does;
 * `/x/event-new` draws it (`ScheduledNewEventScreen`).
 */
export function useOpenFindTimeSchedule(): (
  message: ChatMessage,
  optionId: string,
) => void {
  const router = useRouter();
  return useCallback(
    (message: ChatMessage, optionId: string) => {
      const schedule = findTimeSchedule(message, optionId);
      if (!schedule) return;
      handFindTimeSchedule(schedule);
      router.push(asRoute(scheduleEventPath(schedule.template.key)));
    },
    [router],
  );
}
