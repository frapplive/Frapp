import type { MeetingActionItemMessageLink } from '../entities/meeting-action-item-message.entity';

export const MEETING_ACTION_ITEM_MESSAGE_REPOSITORY =
  'MEETING_ACTION_ITEM_MESSAGE_REPOSITORY';

/**
 * `meeting_action_item_messages`: action items sent as messages when their
 * minutes posted. Chapter-first on every read and write.
 */
export interface IMeetingActionItemMessageRepository {
  /** Claims an item before it is sent. False when it already has a row. */
  claim(
    row: Pick<
      MeetingActionItemMessageLink,
      'meeting_id' | 'item_key' | 'chapter_id' | 'sent_by'
    >,
  ): Promise<boolean>;

  /** Fills in a claim with the message sent for it. */
  setMessage(
    chapterId: string,
    meetingId: string,
    itemKey: string,
    sent: { channel_id: string; message_id: string },
  ): Promise<void>;

  /** Gives back a claim whose message could not be sent. */
  release(chapterId: string, meetingId: string, itemKey: string): Promise<void>;

  /** The rows of these minutes, claims included. */
  listForMeeting(
    chapterId: string,
    meetingId: string,
  ): Promise<MeetingActionItemMessageLink[]>;
}
