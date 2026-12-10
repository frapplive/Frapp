"use client";

import { stageMinutes } from "@repo/chat-core/staged-minutes";
import { useViewerUserId, type MeetingMinutes } from "@repo/hooks";
import { MINUTES_CARD_WORDS, minutesCardLine } from "@repo/validation";
import { ForwardPicker } from "../chat/forward-picker";
import { chatAddress, useGoToConversation } from "../shell/open-channel";

/**
 * Send to a channel on posted minutes (#7285, `spec/behavior/meetings.md`
 * § Sending minutes to a channel): Forward's picker under "Send minutes to"
 * asks only where, and the conversation picked opens with the minutes' card
 * waiting above its composer (`staged-minutes`), where the note is written
 * and Send posts it. Nothing is sent from here.
 *
 * Mounted only while it asks, so the event page reads nobody's chat until
 * then.
 */
export function SendMinutesPicker({
  meeting,
  onClose,
}: {
  meeting: Pick<
    MeetingMinutes,
    "id" | "event_name" | "event_start_time" | "meeting_type" | "other_label"
  >;
  onClose: () => void;
}) {
  const viewerId = useViewerUserId();
  const go = useGoToConversation();
  return (
    <ForwardPicker
      open
      title={MINUTES_CARD_WORDS.pickerTitle}
      viewerId={viewerId}
      onClose={onClose}
      onPick={(destination) => {
        stageMinutes(destination.id, {
          meetingId: meeting.id,
          name: meeting.event_name,
          text: minutesCardLine({
            starts_at: meeting.event_start_time,
            meeting_type: meeting.meeting_type,
            other_label: meeting.other_label ?? null,
          }),
        });
        go(
          chatAddress(
            destination.id,
            destination.direct ? "direct" : "channels",
          ),
        );
      }}
    />
  );
}
