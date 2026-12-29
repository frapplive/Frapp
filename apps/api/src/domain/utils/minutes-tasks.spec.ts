import {
  DEFAULT_MEETING_SECTIONS,
  type MeetingDraftOutput,
} from '@repo/validation';
import type { MinutesTaskOutcome } from './minutes-context';
import type { MinutesDraftRequest } from './minutes-draft';
import type { MinutesRosterMember } from './minutes-sources';
import {
  buildMinutesTasksPrompt,
  checkMinutesTasks,
  MINUTES_TASKS_PROMPT_VERSION,
  NO_MINUTES_TASKS,
  type MinutesTasksOutput,
} from './minutes-tasks';

/**
 * The tasks step (Paul, 2026-12-28). A model says what it thinks the task
 * list is; these prove what it can't do with a wrong answer. The worst one is
 * a list as long as the first pass left it: no job agreed at the meeting is
 * lost, nobody is given one the recording doesn't give them, and nothing is
 * added.
 */

const m = (userId: string, name: string): MinutesRosterMember => ({
  userId,
  name,
  roles: ['Member'],
  checkedIn: true,
});

const ROSTER = [
  m('u-owen', 'Owen Hale'),
  m('u-caleb', 'Caleb Osei'),
  m('u-priya', 'Priya Natarajan'),
  m('u-wes', 'Wes Tanaka'),
];

const TRANSCRIPT = [
  'Speaker 1: Owen here. Caleb, house.',
  'Speaker 2: I need to write the deck letter and get it signed.',
  'Speaker 2: Then I have to send it to the broker by Friday.',
  'Speaker 1: I can sign the deck letter on Wednesday.',
  'Speaker 1: Somebody has to tell the cleaners to skip this week.',
  "Speaker 3: I'll text the cleaners.",
  'Speaker 3: I just texted them, they are skipping it.',
  'Speaker 1: Everybody buy a formal ticket by Friday.',
  'Speaker 4: We could get a photo booth, that would be cool.',
  "Speaker 2: And I'll put a new lock on the deck door tonight.",
  'Speaker 1: Wes, can you order the pizza? Pizza for sixty people.',
  'Speaker 1: All in favor of fixing the porch? That passes, the porch gets fixed.',
  'Speaker 1: Somebody needs to fix the porch.',
].join('\n');

type Item = MeetingDraftOutput['action_items'][number];

const item = (text: string, quote: string, rest: Partial<Item> = {}): Item => ({
  text,
  owner: null,
  due_date: null,
  quote,
  ...rest,
});

const LETTER = item(
  'Write the deck letter',
  'I need to write the deck letter and get it signed.',
);
const SIGN = item(
  'Sign the deck letter',
  'I can sign the deck letter on Wednesday.',
);
const SEND = item(
  'Send the deck letter to the broker',
  'Then I have to send it to the broker by Friday.',
  { due_date: '2026-11-20' },
);
const CLEANERS = item(
  'Tell the cleaners to skip this week',
  'Somebody has to tell the cleaners to skip this week.',
);
const TICKET = item(
  'Buy a formal ticket',
  'Everybody buy a formal ticket by Friday.',
);
const BOOTH = item(
  'Get a photo booth for formal',
  'We could get a photo booth, that would be cool.',
);
const LOCK = item(
  'Put a new lock on the deck door',
  "And I'll put a new lock on the deck door tonight.",
);
const PORCH = item('Fix the porch', 'Somebody needs to fix the porch.');

const request = (
  overrides: Partial<MinutesDraftRequest> = {},
): MinutesDraftRequest => ({
  meetingName: 'Chapter meeting',
  meetingType: 'chapter',
  otherLabel: null,
  // A Monday.
  meetingDate: '2026-11-16',
  sections: DEFAULT_MEETING_SECTIONS,
  roster: ROSTER,
  sources: [
    {
      id: 'S1',
      kind: 'recording',
      label: 'Recording',
      standing: null,
      rank: 0,
      userId: null,
      text: TRANSCRIPT,
    },
  ],
  ...overrides,
});

const partOf = (...items: Item[]): MeetingDraftOutput => ({
  tldr: '',
  summary: '',
  announcements: '',
  decisions: [],
  action_items: items,
  tabled: [],
  officer_reports: '',
  old_business: '',
  new_business: '',
  discussion_log: '',
  conflicts: [],
});

type Task = MinutesTasksOutput['tasks'][number];

const task = (
  from: string[],
  text: string,
  rest: Partial<Task> = {},
): Task => ({
  from,
  text,
  details: '',
  owner: null,
  owner_words: null,
  due_date: null,
  due_words: null,
  ...rest,
});

const check = (
  items: Item[],
  output: Partial<MinutesTasksOutput>,
  overrides: Partial<MinutesDraftRequest> = {},
) =>
  checkMinutesTasks(
    { ...NO_MINUTES_TASKS, ...output },
    [partOf(...items)],
    request(overrides),
  );

const textsOf = (result: ReturnType<typeof check>) =>
  result.items.map((kept) => kept.text);

const CALEB_IS_2 = [{ speaker: 'Speaker 2', member: 'Caleb Osei' }];

describe('one job, one task', () => {
  const steps = [LETTER, SIGN, SEND];
  const joined = task(
    ['A1', 'A2', 'A3'],
    'Get the signed deck letter to the broker',
    {
      details: 'Owen Hale can sign it on Wednesday.',
      owner: 'Caleb Osei',
      due_date: '2026-11-20',
    },
  );

  it('joins the steps of one matter, owned by whoever’s voice took it on', () => {
    const { items, counts } = check(steps, {
      speakers: CALEB_IS_2,
      tasks: [joined],
    });
    expect(items).toEqual([
      {
        text: 'Get the signed deck letter to the broker',
        details: 'Owen Hale can sign it on Wednesday.',
        owner: 'Caleb Osei',
        due_date: '2026-11-20',
        // The officer is shown the line its owner took it on in.
        quote: 'I need to write the deck letter and get it signed.',
        tell: null,
        proved: { owner_user_id: 'u-caleb' },
      },
    ]);
    expect(counts).toMatchObject({
      task_candidate_count: 3,
      task_grouped_count: 2,
      task_put_back_count: 0,
      task_owner_by_voice_count: 1,
    });
  });

  it('puts back an item the joined task no longer says', () => {
    const { items, counts } = check([...steps, LOCK, PORCH], {
      tasks: [{ ...joined, from: ['A1', 'A2', 'A3', 'A4', 'A5'] }],
    });
    expect(items.map((kept) => kept.text)).toEqual([
      'Get the signed deck letter to the broker',
      // Shares only "deck" with it.
      'Put a new lock on the deck door',
      'Fix the porch',
    ]);
    expect(counts.task_put_back_count).toBe(2);
  });

  it('puts back another member’s own share when the task doesn’t name them', () => {
    const PIZZA = item(
      'Order the pizza',
      'Wes, can you order the pizza? Pizza for sixty people.',
      { owner: 'Wes Tanaka' },
    );
    const silent = check([PIZZA, LOCK], {
      tasks: [
        task(['A1', 'A2'], 'Order the pizza and put a new lock on the deck', {
          owner: 'Caleb Osei',
        }),
      ],
    });
    expect(textsOf(silent)).toContain('Order the pizza');
    expect(
      silent.items.find((kept) => kept.text === 'Order the pizza')?.proved,
    ).toEqual({ owner_user_id: 'u-wes' });
  });

  it('never folds a calendar item or a message into a task', () => {
    const event = item(
      'Create event: Formal pizza night',
      'Pizza for sixty people.',
    );
    const message = { ...CLEANERS, tell: { to: null, message: 'Skip it.' } };
    const { items } = check([event, message, LOCK], {
      tasks: [
        task(
          ['A1', 'A2', 'A3'],
          'Formal pizza night, the cleaners and a new lock on the deck door',
        ),
      ],
    });
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ text: event.text });
    expect(items[1]).toMatchObject({
      text: message.text,
      tell: message.tell,
    });
  });

  it('keeps a calendar item’s and a message’s own words, whatever they are rewritten as', () => {
    const event = item('Create event: Formal', 'Pizza for sixty people.');
    expect(
      textsOf(check([event], { tasks: [task(['A1'], 'Plan the formal')] })),
    ).toEqual(['Create event: Formal']);
  });

  it('places each item once, in meeting order, however the answer names it', () => {
    const { items } = check([LETTER, LOCK], {
      tasks: [
        task(['A2'], 'Put a new lock on the deck door'),
        task(['a1.'], 'Write the deck letter'),
        task(['A1', 'A2'], 'Write the deck letter and put a new lock on it'),
        task(['A9'], 'Buy the chapter a boat'),
      ],
      left_out: [{ id: 'A1', why: 'idea', words: null }],
    });
    expect(items.map((kept) => kept.text)).toEqual([
      'Write the deck letter',
      'Put a new lock on the deck door',
    ]);
  });
});

describe('settled in the meeting', () => {
  const settled = (id: string, words: string | null) => ({
    left_out: [{ id, why: 'settled' as const, words }],
  });

  it('leaves out what a later line shows done', () => {
    const { items, counts } = check(
      [CLEANERS, LOCK],
      settled('A1', 'I just texted them, they are skipping it.'),
    );
    expect(items.map((kept) => kept.text)).toEqual([LOCK.text]);
    expect(counts.task_settled_count).toBe(1);
  });

  it.each<[string, Item, string | null]>([
    ['no line at all', CLEANERS, null],
    ['a line nobody said', CLEANERS, 'The cleaners know about it already.'],
    ['a promise to do it', CLEANERS, "I'll text the cleaners."],
    [
      'the vote that approved the work',
      { ...PORCH, quote: 'All in favor of fixing the porch?' },
      'That passes, the porch gets fixed.',
    ],
    [
      'a line from before it came up',
      PORCH,
      'I just texted them, they are skipping it.',
    ],
  ])('puts the item back on %s', (_what, candidate, words) => {
    const result = check([candidate], settled('A1', words));
    expect(textsOf(result)).toEqual([candidate.text]);
    expect(result.counts).toMatchObject({
      task_settled_count: 0,
      task_put_back_count: 1,
    });
  });

  it('takes another note-taker’s line wherever it stands', () => {
    const base = {
      kind: 'notes' as const,
      standing: null,
      rank: 0,
      userId: null,
    };
    const { items } = check(
      [item('Order the pizza', 'someone order the pizza', { source: 'S1' })],
      settled('A1', 'Wes ordered the pizza already'),
      {
        sources: [
          { ...base, id: 'S1', label: 'Owen', text: 'someone order the pizza' },
          {
            ...base,
            id: 'S2',
            label: 'Priya',
            text: 'Wes ordered the pizza already',
          },
        ],
      },
    );
    expect(items).toEqual([]);
  });
});

describe('not one person’s job', () => {
  it('moves a reminder to everyone to the announcements', () => {
    const { items, reminders, counts } = check([TICKET], {
      left_out: [{ id: 'A1', why: 'everyone', words: null }],
    });
    expect(items).toEqual([]);
    expect(reminders).toEqual(['Buy a formal ticket']);
    expect(counts.task_everyone_count).toBe(1);
  });

  it('drops an idea nobody took on, and never work the meeting asked for', () => {
    const { items, counts } = check([BOOTH, PORCH, LOCK], {
      left_out: ['A1', 'A2', 'A3'].map((id) => ({
        id,
        why: 'idea' as const,
        words: null,
      })),
    });
    expect(items.map((kept) => kept.text)).toEqual([
      // "Somebody needs to fix the porch", "I'll put a new lock on".
      'Fix the porch',
      'Put a new lock on the deck door',
    ]);
    expect(counts).toMatchObject({
      task_idea_count: 1,
      task_put_back_count: 2,
    });
  });

  it('keeps one a member owns, whatever it is called', () => {
    const owned = { ...TICKET, owner: 'Wes Tanaka' };
    for (const why of ['everyone', 'idea'] as const) {
      expect(
        textsOf(check([owned], { left_out: [{ id: 'A1', why, words: null }] })),
      ).toEqual([owned.text]);
    }
  });

  it('leaves an item that awards points out of its hands (never a task)', () => {
    const points = item('Give Wes 5 points', 'Wes gets 5 points');
    const { items, counts } = check([points, LOCK], {
      tasks: [task(['A1', 'A2'], 'Give Wes 5 points for the new lock')],
    });
    expect(counts.task_candidate_count).toBe(1);
    // A1 is the lock now: the first pass's numbering skips what isn't shown.
    expect(items).toHaveLength(1);
  });
});

describe('what "Already done" teaches (Paul, 2026-12-28)', () => {
  const doneBefore = (count: number): Partial<MinutesDraftRequest> => ({
    background: {
      meetings: [],
      carried: [],
      standingReports: [],
      taskOutcomes: Array.from(
        { length: count },
        (_, at): MinutesTaskOutcome => ({
          text: `Text the DJ about song ${at}`,
          outcome: 'already_done',
          reworded: false,
          reassigned: false,
        }),
      ),
    },
  });
  const quick: Partial<MinutesTasksOutput> = {
    left_out: [{ id: 'A1', why: 'quick', words: null }],
  };

  it('leaves a job for tonight out only once officers have marked two', () => {
    expect(textsOf(check([LOCK], quick))).toEqual([LOCK.text]);
    expect(textsOf(check([LOCK], quick, doneBefore(1)))).toEqual([LOCK.text]);
    const learned = check([LOCK], quick, doneBefore(2));
    expect(learned.items).toEqual([]);
    expect(learned.counts.task_quick_count).toBe(1);
  });

  it('never leaves out one due later than tomorrow as quick', () => {
    const later = { ...LOCK, due_date: '2026-11-20' };
    expect(textsOf(check([later], quick, doneBefore(5)))).toEqual([later.text]);
    const tomorrow = { ...LOCK, due_date: '2026-11-17' };
    expect(textsOf(check([tomorrow], quick, doneBefore(5)))).toEqual([]);
  });

  it('is told the rule only when there is something to learn from', () => {
    const systemWith = (count: number) =>
      buildMinutesTasksPrompt(request(count > 0 ? doneBefore(count) : {}), [
        partOf(LOCK),
      ]).system;
    expect(systemWith(0)).not.toContain('<background>');
    expect(systemWith(1)).toContain('<background>');
    expect(systemWith(1)).not.toContain('why "quick"');
    expect(systemWith(2)).toContain('why "quick"');
  });

  it('never takes a task’s words from an earlier meeting', () => {
    const { items } = check(
      [LOCK],
      { tasks: [task(['A1'], 'Text the DJ about song 1')] },
      doneBefore(2),
    );
    expect(items.map((kept) => kept.text)).toEqual([LOCK.text]);
  });
});

describe('who does it, and by when', () => {
  const lock = (rest: Partial<Task>) =>
    task(['A1'], 'Put a new lock on the deck door', rest);

  it('gives it to nobody the recording doesn’t', () => {
    const wrongVoice = check([LOCK], {
      speakers: [{ speaker: 'Speaker 2', member: 'Priya Natarajan' }],
      tasks: [lock({ owner: 'Priya Natarajan' })],
    });
    expect(wrongVoice.items[0].proved).toEqual({ owner_user_id: null });
    const noVoice = check([LOCK], { tasks: [lock({ owner: 'Caleb Osei' })] });
    expect(noVoice.items[0].proved).toEqual({ owner_user_id: null });
  });

  it('takes a line near it that asks someone by name', () => {
    const PIZZA = item('Order the pizza', 'Pizza for sixty people.');
    const asked = check([PIZZA], {
      tasks: [
        task(['A1'], 'Order the pizza', {
          owner: 'Wes Tanaka',
          owner_words: 'Wes, can you order the pizza?',
        }),
      ],
    });
    expect(asked.items[0].proved).toEqual({ owner_user_id: 'u-wes' });
    const invented = check([PIZZA], {
      tasks: [
        task(['A1'], 'Order the pizza', {
          owner: 'Priya Natarajan',
          owner_words: 'Priya, can you order the pizza?',
        }),
      ],
    });
    expect(invented.items[0].proved).toEqual({ owner_user_id: null });
  });

  it('keeps a day only when a line says one', () => {
    const dueOf = (rest: Partial<Task>) =>
      check([PORCH], { tasks: [task(['A1'], 'Fix the porch', rest)] }).items[0]
        .due_date;
    expect(dueOf({ due_date: '2026-11-20' })).toBeNull();
    expect(
      dueOf({ due_date: '2026-11-20', due_words: 'done by Friday, promise' }),
    ).toBeNull();
    // Said of the letter, near nothing and about nothing the porch is.
    expect(
      check([SEND], {
        tasks: [
          task(['A1'], 'Send the deck letter to the broker', {
            due_date: '2026-11-20',
          }),
        ],
      }).items[0].due_date,
    ).toBe('2026-11-20');
  });

  it('gives an item it never mentioned its owner by voice all the same', () => {
    const { items } = check([LOCK], { speakers: CALEB_IS_2 });
    expect(items[0]).toMatchObject({
      text: LOCK.text,
      owner: 'Caleb Osei',
      proved: { owner_user_id: 'u-caleb' },
    });
  });
});

describe('when there is no usable answer', () => {
  const all = [LETTER, SIGN, SEND, CLEANERS, TICKET, BOOTH, LOCK, PORCH];

  it('leaves the list as the first pass wrote it', () => {
    const { items, reminders, counts } = check(all, {});
    expect(items.map((kept) => kept.text)).toEqual(all.map((a) => a.text));
    expect(items.map((kept) => kept.quote)).toEqual(all.map((a) => a.quote));
    expect(reminders).toEqual([]);
    expect(counts.task_put_back_count).toBe(0);
  });

  it('survives an answer that leaves everything out', () => {
    for (const why of ['settled', 'everyone', 'idea', 'quick'] as const) {
      const { items } = check(all, {
        left_out: all.map((_, at) => ({ id: `A${at + 1}`, why, words: null })),
      });
      // Someone took these on, or the meeting said someone must.
      expect(items.map((kept) => kept.text)).toEqual(
        expect.arrayContaining([LOCK.text, PORCH.text, CLEANERS.text]),
      );
    }
  });
});

describe('the prompt', () => {
  it('shows the whole meeting, then the numbered follow-ups', () => {
    const { promptVersion, messages } = buildMinutesTasksPrompt(request(), [
      partOf(SEND),
      partOf({ ...LOCK, details: 'The old one is broken.' }),
    ]);
    expect(promptVersion).toBe(MINUTES_TASKS_PROMPT_VERSION);
    const content = String(messages[0].content);
    expect(content).toContain('Date: Monday, 2026-11-16');
    expect(content).toContain(TRANSCRIPT);
    expect(
      content.slice(content.indexOf('Candidates, in meeting order:')),
    ).toBe(
      [
        'Candidates, in meeting order:',
        'A1 Send the deck letter to the broker [due 2026-11-20]',
        '   words: "Then I have to send it to the broker by Friday."',
        'A2 Put a new lock on the deck door',
        '   context: The old one is broken.',
        '   words: "And I\'ll put a new lock on the deck door tonight."',
      ].join('\n'),
    );
  });
});
