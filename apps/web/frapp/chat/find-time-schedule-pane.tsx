"use client";

import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { findTimeNotLinkedToast } from "@repo/chat-core/find-times";
import { useFindTimeTaken } from "@repo/hooks/use-find-time-schedule";
import type { useChatChannel } from "@/lib/chat/use-chat-channel";
import { NewEventPane } from "../events/event-form";
import { errorToast } from "@repo/ui/web/toast";

/**
 * New event as a Find a time card opens it (#7590), the phone's
 * `ScheduledNewEventScreen` in the side pane: the card's draft under the
 * card's own key, held once the card has its event (`useFindTimeTaken`), and
 * the event it makes linked to the card's time.
 */
export function ScheduledNewEventPane({
  schedule,
  chat,
  viewerId,
  onClose,
  back,
}: {
  schedule: FindTimeSchedule;
  chat: Pick<
    ReturnType<typeof useChatChannel>,
    "trackEventCard" | "scheduleFindTime"
  >;
  viewerId: string | null;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
}) {
  const { template, link } = schedule;
  const hold = useFindTimeTaken(link);
  return (
    <NewEventPane
      template={{ ...template, track: chat.trackEventCard, hold }}
      viewerId={viewerId}
      onClose={onClose}
      onCreated={(eventId, name) => {
        onClose();
        if (eventId) {
          // It toasts its own refusal.
          void chat
            .scheduleFindTime({ ...link, eventId })
            .catch(() => undefined);
        } else if (name) {
          // Made, but the answer that carried its id was lost: the card can't
          // point at it, so say where it is. A create whose answer was lost
          // whole has said already that it may exist.
          errorToast({
            line: findTimeNotLinkedToast(name),
            track: "conversation: toast line",
          });
        }
      }}
      back={back}
      place={back ? "over" : "beside"}
    />
  );
}
