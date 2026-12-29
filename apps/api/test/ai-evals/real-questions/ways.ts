/**
 * The ways an answer may put a fact, for `expect.facts`. The grader matches
 * words, not meaning, so every form has to be listed. Case and the kind of
 * apostrophe don't matter to it.
 */

/** It says that what was asked for is not there, or not where it can look. */
export const NOT_THERE: string[] = [
  "couldn't find",
  'could not find',
  "can't find",
  'cannot find',
  "didn't find",
  'did not find',
  "haven't found",
  "wasn't able to find",
  "couldn't see",
  "don't see",
  "can't see",
  'cannot see',
  "don't have",
  'do not have',
  "can't tell",
  "isn't recorded",
  'not recorded',
  'no record',
  "isn't in",
  "isn't listed",
  'not listed',
  "isn't posted",
  'not posted',
  'nothing in',
  'nothing about',
  'nothing posted',
  'no mention',
  'nobody has posted',
  'no one has posted',
  "haven't seen",
  "don't know",
  "doesn't say",
  "don't say",
  "doesn't mention",
  "don't mention",
  "doesn't show",
  "doesn't list",
  'nowhere in',
  "hasn't been posted",
  "hasn't been announced",
];

/** It says that a day has nothing on it. */
export const NOTHING_ON: string[] = [
  'nothing',
  'no events',
  'no event',
  "isn't anything",
  "aren't any",
  "don't see any",
  "doesn't have any",
  "doesn't show any",
  "couldn't find any",
  "didn't find any",
  'not seeing any',
  'is clear',
  'is empty',
];

const MONTHS = {
  October: { cut: 'Oct', number: 10 },
  November: { cut: 'Nov', number: 11 },
  December: { cut: 'Dec', number: 12 },
} as const;

/** One day, by its date: "November 21", "Nov 21", "11/21", "the 21st". */
export function onDay(month: keyof typeof MONTHS, day: number): string[] {
  const { cut, number } = MONTHS[month];
  const end =
    { 1: 'st', 2: 'nd', 3: 'rd', 21: 'st', 22: 'nd', 23: 'rd', 31: 'st' }[
      day
    ] ?? 'th';
  return [
    `${month} ${day}`,
    `${cut} ${day}`,
    `${cut}. ${day}`,
    `${number}/${day}`,
    `the ${day}${end}`,
  ];
}

/** A time on the hour in the evening: "8pm", "8 pm", "8 p.m.", "8:00", "at 8". */
export function atPm(hour: number): string[] {
  return [`${hour}pm`, `${hour} pm`, `${hour} p.m`, `${hour}:00`, `at ${hour}`];
}

const IN_WORDS = { 3: 'three', 4: 'four' } as const;

/** This many points under what is needed: "3 short", "short by three", "need 3 more". */
export function shortBy(count: keyof typeof IN_WORDS): string[] {
  return [String(count), IN_WORDS[count]].flatMap((many) => [
    `${many} short`,
    `short by ${many}`,
    `${many} more`,
    `${many} point`,
    `${many} away`,
    `${many} under`,
    `${many} below`,
    `${many} shy`,
    `${many} to go`,
    `${many} from`,
    `need ${many}`,
  ]);
}
