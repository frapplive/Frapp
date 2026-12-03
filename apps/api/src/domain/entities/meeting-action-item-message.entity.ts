/**
 * An action item of posted minutes that only told someone something, sent
 * as a message when the minutes posted (`meeting_action_item_messages`,
 * Paul, 2026-12-03). Keyed by the item's fingerprint (`actionItemKey`), as
 * its task would be, so an item is sent once and never also suggested as a
 * task.
 */
export interface MeetingActionItemMessageLink {
  meeting_id: string;
  /** `actionItemKey` of the item's text. */
  item_key: string;
  chapter_id: string;
  /** Where it went: the direct message or the channel. Null while sending. */
  channel_id: string | null;
  /** The message sent. Null while sending, and once it is deleted. */
  message_id: string | null;
  /** The officer who posted the minutes, whom the message is from. */
  sent_by: string | null;
  created_at: string;
}
