import {
  MEETING_ITEM_TEXT_MAX_LENGTH,
  meetingSectionLabel,
  meetingTypeLabel,
  minutesTopics,
  type MeetingContent,
  type MinutesNoteLine,
} from '@repo/validation';
import type { MeetingWithoutTranscript } from '#domain/entities/meeting.entity';
import { plainName } from '../../ask/agent/tools-chapter/chapter-tool-kit';
import { flat } from '../../ask/agent/tools-conversations/conversation-lines';
import { oneLine } from '../../ask/ask-lines';
import { minutesSections } from '../../corpus/meeting-minutes-corpus-source';
import type { AppToolContext } from '../app-tool';
import { cardDay } from './when';

/** How both questions about minutes name a meeting and match its words. */

/** "Exec: Budget review", what a meeting is looked for by. */
export function meetingName(row: MeetingWithoutTranscript): string {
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
export function inFull(
  name: string,
  text: string,
  max = MEETING_ITEM_TEXT_MAX_LENGTH,
): string | null {
  const whole = flat(text, max);
  return whole === name ? null : whole;
}

export interface MinutesLine {
  /** The part of the minutes it is in, with its topic for one in the notes. */
  heading: string;
  text: string;
  /** What the notes were about there. */
  topic?: string;
}

/** Every line of one set of minutes but the TL;DR, which says the rest again. */
export function minutesLines(
  content: MeetingContent,
  context: AppToolContext,
): MinutesLine[] {
  return [
    ...content.dates.map(({ date, text }) => ({
      heading: meetingSectionLabel('dates'),
      text: `${text} (${cardDay(date, context)})`,
    })),
    ...minutesSections({
      ...content,
      // The bold line members read is often the only one that names it.
      decisions: content.decisions.map((row) =>
        row.headline ? { ...row, text: `${row.headline}: ${row.text}` } : row,
      ),
      // One that only tells someone something is that person's message.
      action_items: content.action_items.filter((entry) => !entry.tell),
      // By topic, below.
      discussion_log: '',
    }).flatMap(({ heading, text }) =>
      text
        .split('\n')
        .map((line) => line.replace(/^\s*[-•*]\s+/, '').trim())
        .filter(Boolean)
        .map((line) => ({ heading: heading ?? '', text: line })),
    ),
    // A topic's name is what a note under it is about: "Budget" finds them all.
    ...minutesTopics(content.discussion_log).flatMap(({ title, lines }) =>
      (lines.length > 0 ? lines.map(noteText) : [title ?? '']).map((text) => ({
        heading: [meetingSectionLabel('discussion_log'), oneLine(title)]
          .filter(Boolean)
          .join(': '),
        text,
        topic: title ?? '',
      })),
    ),
  ];
}

/** "Treasurer: collected $1,200" is read as a head and the rest of its line. */
function noteText(line: MinutesNoteLine): string {
  return line.kind === 'line' && line.head
    ? `${line.head}: ${line.text}`
    : line.text;
}
