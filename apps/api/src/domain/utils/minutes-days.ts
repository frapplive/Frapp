import { addEventDays } from '@repo/validation';
import { realDate } from './minutes-sources';

const MONTHS = [
  'jan(?:uary)?',
  'feb(?:ruary)?',
  'mar(?:ch)?',
  'apr(?:il)?',
  'may',
  'june?',
  'july?',
  'aug(?:ust)?',
  'sept?(?:ember)?',
  'oct(?:ober)?',
  'nov(?:ember)?',
  'dec(?:ember)?',
];
const ANY_MONTH = `(?:${MONTHS.join('|')})\\b\\.?`;
const WEEKDAYS = [
  'sun(?:day)?',
  'mon(?:day)?',
  'tue(?:s(?:day)?)?',
  'wed(?:s|nesday)?',
  'thu(?:r(?:s(?:day)?)?)?',
  'fri(?:day)?',
  'sat(?:urday)?',
];

/**
 * Whether these words say this very day: "the 21st", "November 21", "11/21",
 * "tomorrow", or its weekday within a week of the meeting. Stronger than
 * `NAMES_A_DAY`, which asks only that some day is named, so it can find a
 * day said a few lines from the item it belongs to.
 */
export function saysDay(
  text: string,
  date: string,
  meetingDate: string,
): boolean {
  if (!realDate(date) || !realDate(meetingDate)) return false;
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8));
  const named = MONTHS[month - 1];
  const said = [
    // "November 21", "Nov. 21st".
    `\\b${named}\\b\\.?\\s+(?:the\\s+)?${day}(?:st|nd|rd|th)?\\b`,
    // "21 November", "the 21st of November".
    `\\b${day}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${named}\\b`,
    // "the 21st", with no other month beside it.
    `(?<!${ANY_MONTH}\\s+(?:the\\s+)?)\\b${day}(?:st|nd|rd|th)\\b(?!\\s+(?:of\\s+)?${ANY_MONTH})`,
    `\\b0?${month}/0?${day}(?!\\d)`,
  ];
  if (date === meetingDate) said.push('\\b(?:tonight|today)\\b');
  if (date === addEventDays(meetingDate, 1)) {
    said.push('\\b(?:tomorrow|tmrw)\\b');
  }
  const week = addEventDays(meetingDate, 7);
  if (date > meetingDate && week !== null && date <= week) {
    said.push(`\\b${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]}\\b`);
  }
  return new RegExp(said.join('|'), 'i').test(text);
}
