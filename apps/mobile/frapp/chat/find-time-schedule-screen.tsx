import { useMemo } from "react";
import { scheduleFindTime } from "@repo/chat-core/chat-client";
import { trackEventCard } from "@repo/chat-core/dispatch";
import type { EventFormTemplateOpening } from "@repo/chat-core/event-form";
import {
  handFindTimeSchedule,
  type FindTimeSchedule,
} from "@repo/chat-core/find-time-schedule";
import {
  FIND_TIME_LINK_FAILED_TITLE,
  findTimeNotLinkedToast,
} from "@repo/chat-core/find-times";
import { MemberFacingError, failureLine } from "@repo/hooks/error-copy";
import { useFindTimeTaken } from "@repo/hooks/use-find-time-schedule";
import {
  SCHEDULE_FIND_TIME_FAILURE,
  withFailureMessage,
} from "@/lib/chat/use-chat-channel";
import { useChatActionContext } from "@/lib/chat/use-chat-runtime";
import { NewEventScreen } from "../events/event-form-screen";
import { errorToast } from "@repo/ui/phone/toast";
import { requestNewest } from "./jump-request";

/**
 * New event as a Find a time card opens it (#7590), web's
 * `ScheduledNewEventPane` as a screen: the card's draft under the card's own
 * key, posting the event's card in the card's conversation as today's sheet
 * does (`trackEventCard`), and held once the card has its event
 * (`useFindTimeTaken`). Once the event is made it is
 * linked to the card's time (chat-core's `scheduleFindTime`), which marks
 * the card Scheduled and closes it; a refused link, or an event whose id
 * was lost, says so in today's words (`FIND_TIME_LINK_FAILED_TITLE`).
 */
export function ScheduledNewEventScreen({
  schedule,
  onLeave,
  onMade,
}: {
  schedule: FindTimeSchedule;
  /** Cancel, or a create whose event can't be opened. */
  onLeave: () => void;
  /** After the event is made: its screen in the form's place. */
  onMade: (eventId: string) => void;
}) {
  const { ctx } = useChatActionContext();
  const hold = useFindTimeTaken(schedule.link);
  const template = useMemo((): EventFormTemplateOpening => {
    // Signed out mid-way: no card to post (the link is refused below).
    if (!ctx) {
      return {
        ...schedule.template,
        channelId: null,
        track: () => {
          throw new Error("No conversation to post in.");
        },
      };
    }
    return {
      ...schedule.template,
      track: (channelId, name) => {
        requestNewest(channelId);
        return trackEventCard(ctx, channelId, name);
      },
    };
  }, [ctx, schedule.template]);

  const link = (eventId: string) => {
    const failed = (error: unknown) =>
      errorToast({
        line: failureLine(error, FIND_TIME_LINK_FAILED_TITLE),
      });
    if (!ctx) {
      failed(new MemberFacingError(SCHEDULE_FIND_TIME_FAILURE));
      return;
    }
    withFailureMessage(
      (onError) =>
        scheduleFindTime({ ...ctx, onError }, { ...schedule.link, eventId }),
      SCHEDULE_FIND_TIME_FAILURE,
    ).catch(failed);
  };

  return (
    <NewEventScreen
      key={schedule.template.key}
      template={{ ...template, hold }}
      onClose={() => {
        handFindTimeSchedule(null);
        onLeave();
      }}
      onCreated={(eventId) => (eventId ? onMade(eventId) : onLeave())}
      settle={(eventId, name) => {
        handFindTimeSchedule(null);
        if (eventId) {
          link(eventId);
        } else if (name) {
          // Made, but the answer that carried its id was lost: the card
          // can't point at it, so say where it is.
          errorToast({
            line: findTimeNotLinkedToast(name),
            track: "find-time-schedule-screen: toast line",
          });
        }
      }}
    />
  );
}
