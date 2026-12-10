/**
 * Posted minutes on their way to the conversation they were sent to (#7285,
 * `spec/behavior/meetings.md` § Sending minutes to a channel). Send to a
 * channel on the event page asks only where, as Forward does (#6524), and the
 * conversation picked opens with the card waiting above its composer. This
 * holds the minutes for the moment between the picker and that conversation.
 *
 * One at a time, in memory, never written to the device. The conversation
 * that opens takes it, once. Any other conversation opening lets it go, so
 * minutes whose conversation never opened (a link that didn't load, Back)
 * can't turn up later over a composer the member didn't pick: nothing is
 * sent without Send in the conversation they chose.
 */

import { minutesCardLine, type MeetingType } from "@repo/validation";

/** The minutes waiting, as the composer's strip names them. */
export interface StagedMinutes {
  meetingId: string;
  /** The meeting's name. */
  name: string;
  /** The card's line: "Sunday, November 29 · Chapter meeting". */
  text: string;
}

let staged: { channelId: string; minutes: StagedMinutes } | null = null;

/** Holds `minutes` for the conversation about to open. */
export function stageMinutes(channelId: string, minutes: StagedMinutes): void {
  staged = { channelId, minutes };
}

/**
 * The minutes waiting for `channelId`, handed over once; `null` when none
 * are. Minutes staged for another conversation are dropped.
 */
export function takeStagedMinutes(channelId: string): StagedMinutes | null {
  const waiting = staged;
  staged = null;
  return waiting?.channelId === channelId ? waiting.minutes : null;
}

/**
 * What the composer's strip names for posted minutes: the meeting's name and
 * the card's line ("Sunday, November 29 · Chapter meeting") in the reader's
 * own zone, read off the minutes as the event page holds them. The card
 * itself is the server's.
 */
export function stagedMinutesOf(meeting: {
  id: string;
  event_name: string;
  event_start_time: string;
  meeting_type: MeetingType;
  other_label?: string | null;
}): StagedMinutes {
  return {
    meetingId: meeting.id,
    name: meeting.event_name,
    text: minutesCardLine({
      starts_at: meeting.event_start_time,
      meeting_type: meeting.meeting_type,
      other_label: meeting.other_label ?? null,
    }),
  };
}
