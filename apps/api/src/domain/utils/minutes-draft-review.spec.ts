import type { MeetingDraftOutput } from '@repo/validation';
import {
  applyReview,
  buildReviewPrompt,
  withReminders,
  isProceduralDecision,
  type ReviewedMinutes,
} from './minutes-draft-review';
import type { DraftedActionItem, MinutesDraftRequest } from './minutes-draft';
import { decisionCandidates } from './minutes-draft-parts';

const empty: MeetingDraftOutput = {
  tldr: '',
  tabled: [],
  summary: '',
  announcements: '',
  decisions: [],
  action_items: [],
  officer_reports: '',
  old_business: '',
  new_business: '',
  discussion_log: '',
  conflicts: [],
};

/** What an editor that kept nothing answers. */
const reviewedNothing: ReviewedMinutes = {
  tldr: '',
  summary: '',
  announcements: '',
  decisions: [],
  officer_reports: '',
  old_business: '',
  new_business: '',
  discussion_log: '',
};

const NO_TASKS = { items: [], reminders: [], finished: [] };

const request: MinutesDraftRequest = {
  meetingName: 'Formal Chapter',
  meetingType: 'chapter',
  otherLabel: null,
  meetingDate: '2026-11-15',
  sections: ['summary', 'decisions', 'action_items', 'discussion_log'],
  roster: [],
  notes: '',
};

const parts: MeetingDraftOutput[] = [
  {
    ...empty,
    summary: 'Elections.',
    decisions: [
      {
        text: 'The chapter voted to move on to new business.',
        vote: null,
        quote: 'All in favor moving on to new business? Any opposed?',
      },
    ],
  },
  {
    ...empty,
    summary: 'New business.',
    discussion_log: 'Rusty Pipes asked to host their afterparty.',
    decisions: [
      {
        text: 'The chapter voted to discuss the Rusty Pipes afterparty request.',
        vote: null,
        quote: 'Seconded. All in favor? All right, okay, cool.',
      },
      {
        text: 'The chapter approved hosting the Rusty Pipes afterparty with conditions.',
        vote: null,
        quote: 'Okay so that passes, with the deposit.',
        source: 'S1',
      },
    ],
    action_items: [
      {
        text: 'Collect the security deposit.',
        owner: null,
        due_date: null,
        quote: 'someone has to get the deposit from them',
      },
    ],
  },
];

describe('the editor’s read over a draft', () => {
  it('numbers every candidate decision in meeting order and never shows the notes', () => {
    expect(decisionCandidates(parts).map((c) => c.id)).toEqual([
      'D1',
      'D2',
      'D3',
    ]);
    const prompt = buildReviewPrompt(request, parts, NO_TASKS);
    const content = String(prompt.messages[0].content);
    expect(content).toContain(
      'D3 (part 2) The chapter approved hosting the Rusty Pipes afterparty with conditions.',
    );
    expect(content).toContain(
      'words: "Okay so that passes, with the deposit."',
    );
    expect(content).toContain('Part 2 of 2:');
    expect(prompt.system).toContain('Drop every procedural step');
  });

  it('keeps an outcome with the words of the line that settled it', () => {
    const reviewed: ReviewedMinutes = {
      ...reviewedNothing,
      decisions: [
        {
          from: ['D3', 'D2'],
          text: 'Approved hosting the Rusty Pipes afterparty on December 5 with a security deposit.',
          vote: null,
        },
        { from: ['D404'], text: 'Bought a boat.', vote: null },
      ],
    };
    const out = applyReview(parts, reviewed, []);
    expect(out.decisions).toEqual([
      {
        text: 'Approved hosting the Rusty Pipes afterparty on December 5 with a security deposit.',
        vote: null,
        quote: 'Okay so that passes, with the deposit.',
        source: 'S1',
      },
      // No words in the notes: verification leaves it out and counts it.
      { text: 'Bought a boat.', vote: null, quote: '' },
    ]);
  });

  it('is shown the settled action items and can’t change them (Paul, 2026-12-28)', () => {
    const items: DraftedActionItem[] = [
      {
        text: 'Collect the security deposit from Rusty Pipes',
        details: 'A condition of approving their afterparty.',
        owner: 'Maya Brandt',
        due_date: '2026-11-20',
        quote: 'Maya will get the deposit from them',
        proved: { owner_user_id: 'u-maya' },
      },
      {
        text: 'Book the van',
        owner: 'Theo Park',
        due_date: null,
        quote: 'the van needs booking',
        proved: { owner_user_id: null },
      },
    ];
    const content = String(
      buildReviewPrompt(request, parts, {
        items,
        reminders: ['Buy a formal ticket'],
        finished: ['Tell the cleaners to skip this week'],
      }).messages[0].content,
    );
    expect(content).toContain(
      '- Collect the security deposit from Rusty Pipes [owner: Maya Brandt] [due 2026-11-20] A condition of approving their afterparty.',
    );
    // An owner the sources don't bear out is never written as said.
    expect(content).toContain('- Book the van\n');
    expect(content).not.toContain('Theo Park');
    expect(content).toContain(
      'Reminders for the whole chapter:\n- Buy a formal ticket',
    );
    expect(content).toContain(
      'Finished during the meeting:\n- Tell the cleaners to skip this week',
    );
    // The first pass's own list is not offered as a second one.
    expect(content).not.toContain('Collect the security deposit.');
    expect(applyReview(parts, reviewedNothing, items).action_items).toEqual(
      items,
    );
  });

  it('never tells the editor that unlisted work was finished', () => {
    // Work the note-takers disagree on, or a template without action items,
    // reaches the editor on no list, and is still to do.
    const { system, messages } = buildReviewPrompt(request, parts, NO_TASKS);
    expect(system).toContain('Whatever else an account calls open stays open');
    expect(String(messages[0].content)).not.toContain('Finished during');
  });

  it('gives every reminder a place in the announcements, once', () => {
    const drafted = applyReview(
      parts,
      { ...reviewedNothing, announcements: 'Formal tickets are due Friday.' },
      [],
    );
    expect(
      withReminders(drafted, [
        'Buy a formal ticket',
        'Turn in receipts within fourteen days',
      ]).announcements,
    ).toBe(
      'Formal tickets are due Friday.\nTurn in receipts within fourteen days',
    );
    expect(withReminders(drafted, [])).toBe(drafted);
    expect(
      withReminders({ ...drafted, announcements: '' }, ['Buy a formal ticket'])
        .announcements,
    ).toBe('Buy a formal ticket');
  });

  it('passes every part’s tabled matters through untouched (#5522)', () => {
    const tabled = [{ text: 'Formal budget', quote: 'push budget' }];
    const out = applyReview(
      [
        { ...empty, tabled },
        { ...empty, tabled: [] },
      ],
      reviewedNothing,
      [],
    );
    expect(out.tabled).toEqual(tabled);
  });

  it('keeps a decision’s headline and passes every part’s dates through (#5562)', () => {
    const dates = [
      { date: '2026-12-05', text: 'Afterparty', quote: 'December 5' },
    ];
    const out = applyReview(
      [{ ...parts[0], dates }, ...parts.slice(1)],
      {
        ...reviewedNothing,
        decisions: [
          {
            from: ['D3'],
            headline: 'Afterparty on December 5',
            text: 'Approved hosting the Rusty Pipes afterparty on December 5 with a security deposit.',
            vote: null,
          },
        ],
      },
      [],
    );
    expect(out.decisions[0]).toMatchObject({
      headline: 'Afterparty on December 5',
    });
    expect(out.dates).toEqual(dates);
  });

  it('takes the words of the candidate that holds the count, whichever is named first', () => {
    const counted: MeetingDraftOutput[] = [
      {
        ...empty,
        decisions: [
          {
            text: 'Motion to approve the afterparty.',
            vote: null,
            quote: 'I move we approve the afterparty',
          },
          {
            text: 'Approved the afterparty.',
            vote: { for: 30, against: 2, abstain: 1 },
            quote: 'Thirty for, two against, one abstain, it passes',
          },
        ],
      },
    ];
    const out = applyReview(
      counted,
      {
        ...reviewedNothing,
        decisions: [
          {
            from: ['D1', 'D2'],
            text: 'Approved the afterparty.',
            vote: { for: 30, against: 2, abstain: 1 },
          },
        ],
      },
      [],
    );
    expect(out.decisions[0].quote).toBe(
      'Thirty for, two against, one abstain, it passes',
    );
  });

  it('reads an id written loosely, and leaves an item naming none without words', () => {
    const out = applyReview(
      parts,
      {
        ...reviewedNothing,
        decisions: [
          { from: ['d1.'], text: 'Kept.', vote: null },
          { from: ['D99'], text: 'Made up.', vote: null },
        ],
      },
      [],
    );
    expect(out.decisions[0].quote).not.toBe('');
    expect(out.decisions[1].quote).toBe('');
  });

  it('takes out a procedural step the review let through', () => {
    const reviewed: ReviewedMinutes = {
      ...reviewedNothing,
      decisions: [
        {
          from: ['D1'],
          text: 'The chapter voted to move on to new business.',
          vote: null,
        },
      ],
    };
    expect(applyReview(parts, reviewed, []).decisions).toEqual([]);
  });

  it.each([
    'The chapter voted to move on to special business instead of holding a pit review.',
    'The chapter voted to move on to announcements.',
    'The chapter voted to discuss the Rusty Pipes afterparty request.',
    'Voted to adjourn.',
    'The chapter voted to open the floor for nominations.',
    'The chapter voted to move on to new business.',
    'The chapter voted to go to the next item.',
  ])('reads "%s" as procedure', (text) => {
    expect(isProceduralDecision(text)).toBe(true);
  });

  it.each([
    'The chapter agreed to have about 30 rush shirts as a rough number.',
    'Paul Carlson was re-elected president by a vote of 9 to 5.',
    'The chapter voted to table the spring break trip until January.',
    'The chapter voted to move the formal to February 7.',
    'The chapter voted to move into the new house on Elm Street.',
    'The chapter voted to go to the regional conference.',
    'The chapter decided to proceed with the venue deposit.',
    'The chapter voted to start a scholarship fund.',
    'The chapter agreed to skip the spring formal.',
    'The chapter approved a motion to begin renovations.',
  ])('keeps "%s"', (text) => {
    expect(isProceduralDecision(text)).toBe(false);
  });
});
