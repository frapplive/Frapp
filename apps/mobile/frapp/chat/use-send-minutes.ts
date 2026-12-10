import { useCallback } from "react";
import { useChannelPass } from "@repo/hooks/channel-pass";
import { MINUTES_CARD_WORDS, type MentionPick } from "@repo/validation";
import { toast } from "../ui/toast";

/**
 * Send for minutes waiting above this conversation's composer (#7285,
 * `spec/behavior/meetings.md` § Sending minutes to a channel), as a
 * forward's Send is (`useForward`): no outbox, the row joins the timeline at
 * once (the Realtime echo merges by id), and a toast says Minutes sent. One
 * that fails rejects, so the composer keeps the minutes and the note
 * waiting; Send again reuses its idempotency key until the note changes
 * (`useChannelPass`).
 */
export function useSendMinutesHere({
  channelId,
  onLanded,
}: {
  channelId: string;
  /** The card is in the timeline: take the list to it. */
  onLanded: () => void;
}): (
  meetingId: string,
  note: string,
  mentionPicks: MentionPick[],
) => Promise<void> {
  const sendMinutes = useChannelPass(channelId).sendMinutes;
  return useCallback(
    async (meetingId: string, note: string, mentionPicks: MentionPick[]) => {
      await sendMinutes(meetingId, note, mentionPicks);
      onLanded();
      // The strip going is all a screen reader would otherwise get.
      toast({ line: MINUTES_CARD_WORDS.sent });
    },
    [sendMinutes, onLanded],
  );
}
