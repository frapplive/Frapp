/**
 * Whether a line said at a meeting finishes a follow-up from it (Paul,
 * 2026-12-28: "make sure it doesn't suggest tasks that get dealt with within
 * the meeting"). The tasks step (`minutes-tasks.ts`) names the line; this
 * reads it. Both mistakes cost something: refusing "Done." puts finished work
 * on an officer's list, and taking "I can do that" for done loses a job
 * someone just accepted.
 */

/**
 * How a line finishes something:
 *
 * - `done`: it says so itself, that the thing happened or is off ("Just
 *   did.", "I texted them", "Never mind, we don't need to"). Said right after
 *   the item, it needs no word of the item's.
 * - `stands`: it says how the thing now is ("the budget sheet is in there
 *   now"), so it has to name what it is about.
 * - `answers`: a plain statement ("the deck door is not a required exit").
 *   It can answer a question, never finish work someone promised.
 */
export type Finish = 'done' | 'stands' | 'answers';

/** Still to come: a promise, a request, a condition. */
const AHEAD =
  /\b(?:will|won['’]t|shall|going to|gonna|can (?:you|we|someone|somebody|anyone)|could|would|should|must|needs? to|needs? \w+ed|have to|has to|had to|got(?:ta| to)|wants?|let['’]s|let me|make sure|remind|remember|try|trying|plan(?:ning)?|hop(?:e|ing)|suppose[d]? to|(?:have|get|got) (?:it|that|this|them|those) (?:\w+ed|done|sent)|by (?:mon|tues|wednes|thurs|fri|satur|sun|tomorrow|tonight|then|next|the)\w*)\b|['’]ll\b/iu;
/** The speaker's own next step, which keeps the matter open. */
const MY_NEXT_STEP =
  /\b(?:(?:I|we)(?:['’]ll| will| can| could| should| need to| have to| still)|(?:I['’]m|I am|we['’]re|we are) (?:going to|gonna|on it|happy to)|I got (?:it|that|this|you)|I['’]ve got (?:it|that|this|you)(?! (?:\w+ )?(?:open|here|up)\b)|I['’]d be|let me|leave it (?:to|with) me|put me down)\b(?!['’]t|\s+not\b)/iu;
/** Not so, not yet, or only if. */
const NOT_SO =
  /\b(?:nobody|no one|none|not|never|yet|still|almost|nearly|half|if|when|once|until|unless|after|before|\w+n['’]t)\b/iu;
const NOT_YET = /\b(?:nobody|no one|yet|still|haven['’]t|hasn['’]t)\b/iu;
/** A vote approves work; it doesn't do it. "I approved it with them" does. */
const VOTES =
  /\b(?:all in favou?r|opposed|passes|motion|so moved|second(?:ed)?|approved?)\b/iu;
const I_APPROVED = /\bI(?:['’]ve)?\s+(?:just |already )?approved\b/iu;

/** Past forms that don't end in "-ed". */
const PAST =
  '(?:done|did|sent|paid|bought|wrote|written|told|found|made|gave|given|brought|took|taken|spoke|spoken|put|built|held|won|went|gone|said|rang|swept|hung)';
/** "-ed" words that say it is still wanted, not that it happened. */
const HAPPENED = `(?!needed|wanted|hoped|planned|tried|supposed|asked for|agreed|promised|offered|volunteered)(?:\\p{L}{2,}ed|${PAST})`;
const DONE = new RegExp(
  [
    // "Done.", "All done", "It's done", "finished", "taken care of".
    `^(?:\\W*(?:yeah|yep|yes|yup|ok|okay|oh|and|so|it['’]s|that['’]s|they['’]re|all|already|just))*\\W*(?:${HAPPENED}|finished|set|sorted|handled)(?:\\s+(?:it|that|them|those|now|already|this morning|today|last night|yesterday))*\\W*$`,
    // "I just texted them", "they wrote back", "we've already paid".
    `\\b(?:I|we|he|she|they|you)(?:['’](?:ve|s|d))?(?:\\s+(?:have|has|had|just|already|actually|also|both|all))*\\s+${HAPPENED}\\b`,
    // "Dana already sent it".
    `\\b(?:just|already)\\s+${HAPPENED}\\b`,
    // "It's sent", "that is taken care of", "they're all booked".
    `\\b(?:it|that|they|those|these)(?:['’](?:s|re)| is| are| was| were| has been| have been)(?:\\s+(?:all|already|now|just|been))*\\s+(?:${HAPPENED}|in|up|gone|set|ready|sorted)\\b`,
    `\\b(?:they|he|she) (?:already )?(?:knows?)\\b`,
  ].join('|'),
  'iu',
);
/** "We don't need to", "let's not", "never mind": it is off. */
const CALLED_OFF =
  /\b(?:(?:do|does)(?:n['’]t| not) (?:need|have) (?:to|it|that|them|one)|no need|never ?mind|let['’]s (?:not|skip|drop|scrap|forget)|(?:not|isn['’]t|aren['’]t) (?:going to|gonna) (?:do|bother|need|happen)|(?:not|isn['’]t|aren['’]t) (?:doing|happening|needed|worth)|won['’]t (?:be )?(?:doing|need)|forget (?:it|that|about)|(?:decided|voted|agreed) (?:against|not to)|call(?:ed|ing)? (?:it|that) off|(?:cancel(?:l?ed)?|scrap(?:ped)?|skip(?:ping)?|drop(?:ping)?) (?:it|that|this))\b/iu;
/** Off for today is not off. */
const FOR_NOW =
  /\b(?:tonight|today|right now|right away|yet|this week|alone)\b/iu;
/** "The sheet is in there now", "the boxes are here", "the bus is booked". */
const STANDS = new RegExp(
  `(?:\\b(?:is|are|was|were|has been|have been|got)|['’](?:s|re))(?:\\s+(?:all|already|now|just|been))*\\s+(?:${HAPPENED}|in|up|out|there|here|set|ready|back|finished)\\b`,
  'iu',
);

/** One spoken or written line, without the speaker it is under. */
function withoutLabel(line: string): string {
  return line.replace(/^[^:\n]{1,40}:\s+/, '');
}

/** The best way this line finishes something, or null when it doesn't. */
export function howItFinishes(line: string): Finish | null {
  const sentences = withoutLabel(line).match(/[^.?!\n]+[.?!]*/g) ?? [];
  const said = sentences.filter((sentence) => !/\?\W*$/.test(sentence));
  const clauses = said.flatMap((sentence) =>
    sentence.split(/[,;:\u2014]|\s(?:and|but|so|because|since)\s/iu),
  );
  // Whoever says it is taking it further, whatever else the line says:
  // "Never mind, I'll do it", "I sent one, I'll send the other Friday".
  const off = (clause: string) =>
    CALLED_OFF.test(clause) && !FOR_NOW.test(clause);
  const open = clauses.some(
    (clause) => !off(clause) && MY_NEXT_STEP.test(clause),
  );
  if (open) return null;
  if (clauses.some(off)) return 'done';
  const settled = clauses.filter(
    (clause) =>
      !AHEAD.test(clause) && (!VOTES.test(clause) || I_APPROVED.test(clause)),
  );
  const holds = settled.filter((clause) => !NOT_SO.test(clause));
  if (holds.some((clause) => DONE.test(clause))) return 'done';
  if (holds.some((clause) => STANDS.test(clause))) return 'stands';
  return said.some(
    (sentence) =>
      !AHEAD.test(sentence) &&
      !VOTES.test(sentence) &&
      !NOT_YET.test(sentence) &&
      // "Yeah.", "Sounds good.": assent, not an answer.
      (sentence.match(/[\p{L}\p{N}'’]+/gu) ?? []).length >= 4,
  )
    ? 'answers'
    : null;
}
