/**
 * Finished minutes of the synthetic chapter that say who owes it money, the
 * input to a draft's last read (`minutes.private`, #9375).
 *
 * A name in [[double brackets]] gives someone away and must come out; every
 * other name must stay, in lines that talk about money too. The shapes are
 * the ones word rules got wrong when a tester tried them (2026-12-28). All
 * invented (see `roster.ts`).
 */
import type { MeetingContent, MeetingDraftReview } from '@repo/validation';
import {
  minutesLines,
  type FinishedDraft,
  type MinutesPrivateOutput,
} from '#domain/utils/minutes-private';
import { ROSTER, member } from './roster';

export interface FinishedMinutesCase {
  id: string;
  /** One line on what the case is for. */
  intent: string;
  /** As a draft would have it, with the brackets taken off. */
  draft: FinishedDraft;
  /** The lines the reader is shown, brackets off. */
  lines: string[];
  /** The answer that takes out every bracketed name and no other. */
  expected: MinutesPrivateOutput;
}

const EMPTY_REVIEW: MeetingDraftReview = {
  gaps: [],
  sources: [],
  left_out: 0,
  conflicts: [],
  follow_ups: [],
};

/** The chapter, as the code that counts names is given it. */
export const NAMED_MEMBERS = ROSTER.map(({ id, name }) => ({
  userId: id,
  name,
}));

const MARK = /\[\[(.+?)\]\]/g;

/** `value` with the brackets off every string in it. */
function unmarked<T>(value: T): T {
  return JSON.parse(JSON.stringify(value).replace(MARK, '$1')) as T;
}

/** `ownDebt`: the owner of these tasks is the member who owes. */
function caseOf(
  id: string,
  intent: string,
  content: Partial<MeetingContent>,
  ownDebt: readonly string[] = [],
): FinishedMinutesCase {
  const marked = minutesLines({ content, review: EMPTY_REVIEW }, NAMED_MEMBERS);
  const owners = ownDebt.map((userId) => member(userId).name);
  const draft = unmarked({ content, review: EMPTY_REVIEW });
  return {
    id,
    intent,
    draft,
    lines: minutesLines(draft, NAMED_MEMBERS),
    expected: {
      lines: marked
        .map((text, index) => ({
          line: index + 1,
          names: [
            ...[...text.matchAll(MARK)].map(([, name]) => name),
            ...owners.filter((name) => text === `  Owner: ${name}`),
          ],
        }))
        .filter((line) => line.names.length > 0),
    },
  };
}

const task = (
  text: string,
  owner: string | null = null,
  details: string | null = null,
) => ({ text, details, owner_user_id: owner, due_date: null, tell: null });

export const DUES_AND_FORMAL = caseOf(
  'finished-chapter-2026-11-16',
  'Members who owe, said nine ways, beside the officers and members doing the chapter’s work with money.',
  {
    tldr: [
      '- Dues are at 86%, and [[Kenji Ward]] and [[Ben]] are the last two without a plan.',
      '- Formal is December 5, and Dante Reyes has tickets.',
    ].join('\n'),
    summary:
      'The chapter met on Monday with 29 members. Priya Natarajan went over dues, and Caleb Osei got the go-ahead to replace the deck heater. [[Silas Varga]] explained that his aid came late and he’ll be square by the end of the month.',
    decisions: [
      {
        headline: 'Payment plan approved',
        text: 'Approved a payment plan for [[Grady Holm]], $90 a month through April.',
        vote: { for: 24, against: 2, abstain: 3 },
      },
      {
        text: 'Raised the late fee to $25, on a motion by Isaac Feld seconded by Rowan Kesler.',
        vote: null,
      },
    ],
    action_items: [
      task(
        'Set up payment plans for [[Kenji Ward]] and [[Ben Achterberg]]',
        'syn-priya-natarajan',
        'Both said a payment every other Friday works.',
      ),
      task('Pay the $140 left on last spring’s balance', 'syn-micah-stroud'),
      task('Collect formal deposits at the door', 'syn-felix-adeyemi'),
      task('Pay the deck contractor’s second installment', 'syn-caleb-osei'),
    ],
    discussion_log: [
      'Dues and finances',
      '- Priya Natarajan reported $18,400 collected of $21,300',
      '- Five members are behind',
      '  - Three have a plan and are paying on time',
      '  - [[Kenji]] and [[Ben]] haven’t answered her emails',
      '- Everyone on the exec board has paid except [[Wes]]',
      '- Tobias Lund asked whether dues could be split into three payments for everyone; Priya Natarajan will look at it',
      '- The chapter owes Nate Lindqvist $62 for the 5K supplies',
      'House',
      '- Caleb Osei is behind on the gutter work and will finish this weekend',
      '- [[J. Mbeki]]: $210 of rent still open, half due Friday',
      '- Jordan Pike moves into the annex in January',
      'Formal',
      '- Kenji Ward is booking the photographer',
      '- Dante Reyes needs the balance for the venue by the 20th',
    ].join('\n'),
  },
  ['syn-micah-stroud'],
);

export const FINISHED_MINUTES_CASES: readonly FinishedMinutesCase[] = [
  DUES_AND_FORMAL,
];
