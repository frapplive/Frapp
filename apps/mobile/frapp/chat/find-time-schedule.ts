import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import {
  findTimeSchedule,
  handFindTimeSchedule,
} from "@repo/chat-core/find-time-schedule";
import type { ChatMessage } from "@repo/chat-core/types";
import { asRoute } from "@/lib/href";
import { scheduleEventPath } from "../shell/places";
import type { ScreenChannel } from "./screen-channel";

/**
 * A Find a time card's Make the event on the phone (#7590): New event pushed
 * over the conversation, filled in from the card, the time pressed and the
 * people in the conversation (`findTimeSchedule`), as web's opens it in the
 * side pane. The address carries its key (`?schedule=`); the template and the
 * link ride beside it (`handFindTimeSchedule`), as a posted meeting's name
 * does; `/event-new` draws it (`ScheduledNewEventScreen`).
 */
export function useOpenFindTimeSchedule(
  channel: ScreenChannel,
  readerIds: readonly string[] | null,
): (message: ChatMessage, optionId: string) => void {
  const router = useRouter();
  // Read when a card is pressed: the rows' kit must not change with the
  // channel's own row, which every new message rewrites, or every message is
  // drawn again each time.
  const here = useRef({ channel, readerIds });
  useEffect(() => {
    here.current = { channel, readerIds };
  }, [channel, readerIds]);
  return useCallback(
    (message: ChatMessage, optionId: string) => {
      const schedule = findTimeSchedule(
        message,
        optionId,
        here.current.channel,
        here.current.readerIds,
      );
      if (!schedule) return;
      handFindTimeSchedule(schedule);
      router.push(asRoute(scheduleEventPath(schedule.template.key)));
    },
    [router],
  );
}
