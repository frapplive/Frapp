import {
  MEETING_ITEM_TEXT_MAX_LENGTH,
  meetingTypeLabel,
} from '@repo/validation';
import type { MeetingSummary } from '#domain/entities/meeting.entity';
import { plainName } from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { flat } from '../../ask/agent/tools-conversations/conversation-lines';
import { oneLine } from '../../ask/ask-lines';

/** How both questions about minutes name a meeting and match its words. */

/** "Exec: Budget review", what a meeting is looked for by. */
export function meetingName(row: MeetingSummary): string {
  return `${meetingTypeLabel(row.meeting_type, row.other_label)}: ${oneLine(row.event_name)}`;
}

/** `text` has every word of `words`. */
export function covers(text: string, words: string): boolean {
  const name = plainName(text);
  return plainName(words)
    .split(' ')
    .every((word) => name.includes(word));
}

/** An item's whole text, when `name` isn't all of it. */
export function inFull(name: string, text: string): string | null {
  const whole = flat(text, MEETING_ITEM_TEXT_MAX_LENGTH);
  return whole === name ? null : whole;
}
