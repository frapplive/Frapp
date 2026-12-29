import type { MeetingContent, MeetingDraftReview } from '@repo/validation';
import {
  buildMinutesPrivatePrompt,
  minutesLines,
  withoutPrivateNames,
  type FinishedDraft,
  type MinutesPrivateOutput,
} from './minutes-private';

const TYLER = '00000000-0000-4000-8000-000000000001';
const PRIYA = '00000000-0000-4000-8000-000000000002';
const MEMBERS = [
  { userId: TYLER, name: 'Tyler Novak' },
  { userId: PRIYA, name: 'Priya Natarajan' },
];

const REVIEW: MeetingDraftReview = {
  gaps: [],
  sources: [],
  left_out: 0,
  conflicts: [],
  follow_ups: [],
};
const draftOf = (
  content: Partial<MeetingContent>,
  review: Partial<MeetingDraftReview> = {},
): FinishedDraft => ({ content, review: { ...REVIEW, ...review } });

/** The answer that names `names` on every line that has one of them. */
const naming = (
  draft: FinishedDraft,
  ...names: string[]
): MinutesPrivateOutput => ({
  lines: minutesLines(draft, MEMBERS).flatMap((text, index) => {
    const found = names.filter((name) => text.includes(name));
    return found.length > 0 ? [{ line: index + 1, names: found }] : [];
  }),
});
/** The draft with everyone in `names` counted, wherever a line has them. */
const counting = (draft: FinishedDraft, ...names: string[]) =>
  withoutPrivateNames(draft, naming(draft, ...names), MEMBERS).draft;
const task = (
  text: string,
  rest: Partial<MeetingContent['action_items'][number]> = {},
) => ({ text, owner_user_id: null, due_date: null, ...rest });

describe('withoutPrivateNames', () => {
  it('counts who owes in every part of the minutes, and leaves the rest', () => {
    const owed = 'Tyler is behind on dues.';
    const draft = draftOf({
      tldr: `- ${owed}\n- Formal is Friday.`,
      summary: owed,
      dates: [{ date: '2026-12-01', text: 'Tyler’s first payment' }],
      decisions: [
        { text: `Agreed that ${owed}`, headline: owed, vote: null },
        { text: 'Approved the DJ.', vote: null },
      ],
      action_items: [
        task('Meet with Tyler', { owner_user_id: PRIYA, details: owed }),
      ],
      tabled: [
        {
          text: 'Tyler’s fine',
          first_meeting_id: null,
          first_start_time: null,
          times: 1,
        },
      ],
      announcements: owed,
      discussion_log: `Dues\n- ${owed}\n- Priya reported.`,
      officer_reports: owed,
      old_business: owed,
      new_business: owed,
    });
    const {
      draft: out,
      hidden,
      missed,
    } = withoutPrivateNames(draft, naming(draft, 'Tyler'), MEMBERS);
    const counted = 'One member is behind on dues.';
    expect(out.content).toEqual({
      tldr: `- ${counted}\n- Formal is Friday.`,
      summary: counted,
      dates: [{ date: '2026-12-01', text: 'One member’s first payment' }],
      decisions: [
        {
          text: 'Agreed that one member is behind on dues.',
          headline: counted,
          vote: null,
        },
        { text: 'Approved the DJ.', vote: null },
      ],
      action_items: [
        task('Meet with one member', {
          owner_user_id: PRIYA,
          details: counted,
        }),
      ],
      tabled: [
        {
          text: 'One member’s fine',
          first_meeting_id: null,
          first_start_time: null,
          times: 1,
        },
      ],
      announcements: counted,
      discussion_log: `Dues\n- ${counted}\n- Priya reported.`,
      officer_reports: counted,
      old_business: counted,
      new_business: counted,
    });
    expect({ hidden, missed }).toEqual({ hidden: 13, missed: 0 });
  });

  it('leaves a draft that names nobody exactly as it was', () => {
    const draft = draftOf({ summary: 'Two members are on plans.' });
    expect(withoutPrivateNames(draft, { lines: [] }, MEMBERS)).toEqual({
      draft,
      hidden: 0,
      missed: 0,
    });
  });

  it('joins a list of names into one count', () => {
    const draft = draftOf({
      discussion_log: 'Payment plans\n- Tyler\n- Owen\n- Caleb\n- One member\n',
    });
    const { content } = counting(draft, 'Tyler', 'Owen', 'Caleb');
    expect(content.discussion_log).toBe(
      'Payment plans\n- Three members\n- One member',
    );
  });

  it('takes the owner off a task that is their own debt, and only then', () => {
    const items = [
      task('Pay the last $40 of dues', { owner_user_id: TYLER }),
      task('Collect dues', { owner_user_id: PRIYA }),
    ];
    const draft = draftOf({ action_items: items });
    const { content } = counting(draft, 'Tyler Novak');
    expect(content.action_items).toEqual([
      { ...items[0], owner_user_id: null },
      items[1],
    ]);
  });

  it('sends no message that names who owes, or goes to them about it', () => {
    const tell = (to: string, message: string) => ({
      message,
      to_user_id: to,
      to_channel_id: null,
    });
    const items = [
      task('Remind him', { tell: tell(TYLER, 'Your plan starts\nFriday.') }),
      task('Update Priya', { tell: tell(PRIYA, 'Tyler paid $40.') }),
      task('Thank Priya', { tell: tell(PRIYA, 'Thank you!') }),
    ];
    const draft = draftOf({ action_items: items });
    const { content } = counting(draft, 'Tyler');
    expect(content.action_items?.map((item) => item.tell)).toEqual([
      null,
      null,
      items[2].tell,
    ]);
  });

  describe('everything an item says about the same matter', () => {
    const owed = task('Set up a payment plan with Tyler', {
      owner_user_id: TYLER,
      details: 'Novak has until Friday.',
      tell: {
        message: 'Your plan starts Friday.',
        to_user_id: TYLER,
        to_channel_id: null,
      },
    });

    it('goes by whoever one line of it gives away', () => {
      const draft = draftOf({
        action_items: [owed, task('Order pizza', { owner_user_id: TYLER })],
      });
      const { draft: out } = withoutPrivateNames(
        draft,
        { lines: [{ line: 2, names: ['Tyler'] }] },
        MEMBERS,
      );
      expect(out.content.action_items).toEqual([
        {
          ...owed,
          text: 'Set up a payment plan with one member',
          owner_user_id: null,
          details: 'One member has until Friday.',
          tell: null,
        },
        // Their other work stays theirs.
        task('Order pizza', { owner_user_id: TYLER }),
      ]);
    });

    it('keeps the officer who handles it, and their message', () => {
      const handled = {
        ...owed,
        owner_user_id: PRIYA,
        tell: { ...owed.tell!, to_user_id: PRIYA, message: 'Send the form.' },
      };
      const out = counting(draftOf({ action_items: [handled] }), 'Tyler');
      expect(out.content.action_items?.[0]).toMatchObject({
        owner_user_id: PRIYA,
        tell: handled.tell,
      });
    });

    it('takes them out of a decision’s headline and its words alike', () => {
      const draft = draftOf({
        decisions: [
          {
            headline: 'Plan for Tyler',
            text: 'Tyler pays $40 a month.',
            vote: null,
          },
        ],
      });
      const { draft: out } = withoutPrivateNames(
        draft,
        { lines: [{ line: 3, names: ['Tyler'] }] },
        MEMBERS,
      );
      expect(out.content.decisions?.[0]).toMatchObject({
        headline: 'Plan for one member',
        text: 'One member pays $40 a month.',
      });
    });
  });

  it('keeps what stands behind an item matched to it', () => {
    const text = 'Give Tyler until Friday to pay';
    const source = {
      kind: 'action_item' as const,
      text,
      quote: 'Tyler has until Friday',
      from: 'Your notes',
    };
    const version = {
      from: 'Your notes',
      quote: 'Tyler has until Friday',
      text,
      vote: null,
      owner_user_id: TYLER,
      due_date: null,
    };
    const draft = draftOf(
      { action_items: [task(text, { owner_user_id: TYLER })] },
      {
        sources: [source],
        conflicts: [
          {
            kind: 'action_item',
            about: 'The deadline',
            versions: [version, { ...version, text: 'Give Tyler a month' }],
            chosen: 0,
            settled_by: null,
          },
        ],
      },
    );
    // Only the item's own line is found.
    const { draft: out } = withoutPrivateNames(
      draft,
      { lines: [{ line: 2, names: ['Tyler'] }] },
      MEMBERS,
    );
    const counted = 'Give one member until Friday to pay';
    expect(out.content.action_items?.[0].text).toBe(counted);
    // The officer's own copy of what was said stays whole.
    expect(out.review.sources).toEqual([{ ...source, text: counted }]);
    expect(out.review.conflicts[0].versions).toEqual([
      { ...version, text: counted, owner_user_id: null },
      { ...version, text: 'Give one member a month', owner_user_id: null },
    ]);
  });

  it('never leaves two items that read the same', () => {
    const items = [
      task('Meet with Tyler about dues.', { due_date: '2026-12-01' }),
      task('Meet with Owen about dues', { due_date: '2026-12-08' }),
    ];
    const source = (text: string) => ({
      kind: 'action_item' as const,
      text,
      quote: text,
      from: 'Your notes',
    });
    const out = counting(
      draftOf(
        { action_items: items },
        { sources: items.map(({ text }) => source(text)) },
      ),
      'Tyler',
      'Owen',
    );
    const said = [
      'Meet with one member about dues.',
      'Meet with another member about dues',
    ];
    expect(out.content.action_items?.map(({ text }) => text)).toEqual(said);
    expect(out.review.sources.map(({ text }) => text)).toEqual(said);
  });

  it('leaves two items the draft wrote the same as they are', () => {
    const items = [task('Order pizza'), task('Order pizza')];
    const draft = draftOf({ action_items: items, summary: 'Tyler owes $40.' });
    expect(counting(draft, 'Tyler').content.action_items).toEqual(items);
  });

  it('tells a counted item apart from one that was written as a count', () => {
    const draft = draftOf({
      action_items: [task('Meet with Tyler'), task('Meet with one member')],
    });
    expect(
      counting(draft, 'Tyler').content.action_items?.map(({ text }) => text),
    ).toEqual(['Meet with one member', 'Meet with another member']);
  });

  it('keeps every field inside its limit when a count is longer than a name', () => {
    const headline = `Al ${'x'.repeat(117)}`;
    const draft = draftOf({
      decisions: [{ text: `Al ${'y'.repeat(997)}`, headline, vote: null }],
    });
    const { content } = counting(draft, 'Al');
    expect(content.decisions?.[0].headline).toMatch(/^One member x+$/);
    expect(content.decisions?.[0].headline).toHaveLength(120);
    expect(content.decisions?.[0].text).toHaveLength(1000);
  });

  it.each([
    ['a line that doesn’t write it', { line: 3, names: ['Tyler'] }],
    ['a line past the end', { line: 40, names: ['Tyler'] }],
    ['a figure', { line: 2, names: ['$40'] }],
  ])('says so when a name is given for %s', (_why, found) => {
    const draft = draftOf({ summary: 'Tyler owes $40.\nPriya reported.' });
    expect(withoutPrivateNames(draft, { lines: [found] }, MEMBERS)).toEqual({
      draft,
      hidden: 0,
      missed: 1,
    });
  });
});

describe('buildMinutesPrivatePrompt', () => {
  it('numbers the lines as the answer is read back', () => {
    const draft = draftOf({
      summary: 'Dues came up.\nTyler owes $40.',
      action_items: [task('Collect dues', { owner_user_id: PRIYA })],
    });
    const { messages } = buildMinutesPrivatePrompt(
      minutesLines(draft, MEMBERS),
      ['Priya Natarajan (Treasurer)'],
    );
    expect(messages[0].content).toBe(
      [
        'Chapter members (name, then the offices and roles they hold; * checked in to this meeting):',
        'Priya Natarajan (Treasurer)',
        '',
        'The minutes:',
        '1| Summary',
        '2| Dues came up.',
        '3| Tyler owes $40.',
        '4| Action items',
        '5| - Collect dues',
        '6|   Owner: Priya Natarajan',
      ].join('\n'),
    );
  });
});
