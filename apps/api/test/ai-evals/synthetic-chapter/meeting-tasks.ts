/**
 * A recorded meeting of the synthetic chapter with the follow-ups a first
 * pass pulls out of it, the input to the tasks step (`minutes.tasks`), and
 * the task list it should come to.
 *
 * The follow-ups are the shapes Paul named (2026-12-28) and the ones a first
 * pass makes of them: one job written as its steps, work finished before the
 * meeting ended, reminders to the whole chapter, and an idea nobody took on.
 * Which of them the dismissals of #7877 were is not known. Everyone speaks as "Speaker N",
 * as a transcript has them, so most owners can only be told by whose voice
 * said "I'll do it". All invented (see `roster.ts`).
 */
import type { MeetingDraftOutput } from '@repo/validation';
import type { MinutesTasksOutput } from '#domain/utils/minutes-tasks';
import type { ExpectedItem } from './meeting-notes';

export interface MeetingTasksCase {
  id: string;
  /** One line on what the case is for. */
  intent: string;
  meetingTitle: string;
  meetingType: 'chapter' | 'exec' | 'committee';
  /** `YYYY-MM-DD`. */
  date: string;
  transcript: string;
  /** What the first pass listed, in meeting order: A1, A2… */
  candidates: MeetingDraftOutput['action_items'];
  /** The jobs left when the meeting ended, each a task of its own. */
  tasks: (ExpectedItem & { due?: string | null })[];
  /** What must not be on the list, by the words that would give it away. */
  notTasks: { keywords: string[]; why: 'settled' | 'everyone' | 'idea' }[];
}

const follow = (
  text: string,
  quote: string,
  rest: Partial<MeetingDraftOutput['action_items'][number]> = {},
): MeetingDraftOutput['action_items'][number] => ({
  text,
  details: '',
  owner: null,
  due_date: null,
  quote,
  source: 'S1',
  tell: null,
  ...rest,
});

export const HOUSE_AND_FORMAL: MeetingTasksCase = {
  id: 'tasks-chapter-2026-11-16',
  intent:
    'Twenty follow-ups that are ten jobs: steps of one matter, three things finished in the room, two reminders to everyone, one idea.',
  meetingTitle: 'Chapter meeting',
  meetingType: 'chapter',
  date: '2026-11-16',
  transcript: [
    "Speaker 1: Okay, it's seven, let's start. Owen here, for the recording. Eli, do we have quorum?",
    "Speaker 2: Twenty-nine, so yeah, we're good.",
    'Speaker 1: Caleb, house first.',
    'Speaker 3: Right, the deck. Our insurance broker, Lorna Whitfield, takes $360 off if she gets a signed letter saying the deck is closed December through March. So I need to write that letter, get it signed, and send it to her by Friday.',
    "Speaker 1: I'll sign it whenever you have it.",
    "Speaker 3: You'll have it Wednesday. And I'll put a lock on the deck door before the 1st.",
    'Speaker 4: Are we even allowed to lock it? Somebody should check the fire report.',
    "Speaker 3: I've got it open right here. Page three says the deck door is not a required exit, so we're allowed.",
    'Speaker 3: Last one, somebody has to tell the cleaners to skip this week.',
    'Speaker 5: I just texted them. They wrote back, they are skipping it.',
    'Speaker 1: Perfect. Priya, money.',
    "Speaker 6: Two members still haven't answered me about dues. I'll message them both again tomorrow.",
    "Speaker 6: And everybody, receipts go in within fourteen days. I'm not chasing them anymore.",
    'Speaker 1: Can you drop the budget sheet in the exec chat so we can look at it?',
    'Speaker 6: One second. Okay, the budget sheet is in there now.',
    'Speaker 1: I see it, thanks. Dante, formal.',
    "Speaker 7: So the venue wants our final count by November 30th. I'll get that count to them.",
    "Speaker 7: They want the other half of the deposit that same day, it's $750. Priya and I will sort that out.",
    "Speaker 7: Buses, I've got two quotes. I still have to call the third company, and then I'll book the cheapest one by Monday.",
    'Speaker 8: We could get a photo booth, that would be cool.',
    'Speaker 7: Yeah, maybe some year.',
    'Speaker 1: Buy your formal tickets by Friday, everybody. Wes, sober monitors.',
    "Speaker 9: I need three more for formal. If nobody signs up by Sunday I'll draw names at dinner, and then I'll post the list in the house channel.",
    'Speaker 1: Who can drive the recycling over on Saturday?',
    'Speaker 10: I can do that. This is Ravi, for the recording.',
    'Speaker 1: Thanks. Nate, food drive.',
    "Speaker 11: Somebody has to pick up the boxes from the pantry on Thursday, I've got class.",
    'Speaker 1: Anyone? No? Okay, find somebody.',
    "Speaker 11: Yeah, I'll ask around. And I'll make the calendar event for the food drive, it's December 5th.",
    "Speaker 1: Good. That's everything, thanks all.",
  ].join('\n'),
  candidates: [
    follow(
      'Write the deck closure letter for the insurance broker',
      'So I need to write that letter, get it signed, and send it to her by Friday.',
      { due_date: '2026-11-20' },
    ),
    follow(
      'Sign the deck closure letter',
      "I'll sign it whenever you have it.",
    ),
    follow(
      'Send the signed deck letter to Lorna Whitfield',
      'So I need to write that letter, get it signed, and send it to her by Friday.',
      {
        details:
          'Lorna Whitfield, the insurance broker, takes $360 off for it.',
        due_date: '2026-11-20',
      },
    ),
    follow(
      'Put a lock on the deck door',
      "And I'll put a lock on the deck door before the 1st.",
      { due_date: '2026-11-30' },
    ),
    follow(
      'Check the fire report on locking the deck door',
      'Somebody should check the fire report.',
    ),
    follow(
      'Tell the cleaners to skip this week',
      'Last one, somebody has to tell the cleaners to skip this week.',
      { tell: { to: null, message: 'Please skip the house this week.' } },
    ),
    follow(
      'Message the two members who have not answered about dues',
      "I'll message them both again tomorrow.",
      { due_date: '2026-11-17' },
    ),
    follow(
      'Turn in receipts within fourteen days',
      'And everybody, receipts go in within fourteen days.',
    ),
    follow(
      'Share the budget sheet in the exec chat',
      'Can you drop the budget sheet in the exec chat so we can look at it?',
    ),
    follow(
      'Send the venue the final formal count',
      "So the venue wants our final count by November 30th. I'll get that count to them.",
      { due_date: '2026-11-30' },
    ),
    follow(
      'Pay the other half of the venue deposit',
      "They want the other half of the deposit that same day, it's $750. Priya and I will sort that out.",
      { due_date: null },
    ),
    follow(
      'Call the third bus company for a quote',
      "I still have to call the third company, and then I'll book the cheapest one by Monday.",
      { due_date: '2026-11-23' },
    ),
    follow(
      'Book the cheapest formal bus',
      "I still have to call the third company, and then I'll book the cheapest one by Monday.",
      { due_date: '2026-11-23' },
    ),
    follow(
      'Get a photo booth for formal',
      'We could get a photo booth, that would be cool.',
    ),
    follow(
      'Buy a formal ticket',
      'Buy your formal tickets by Friday, everybody.',
      { due_date: '2026-11-20' },
    ),
    follow(
      'Find three more sober monitors for formal',
      "I need three more for formal. If nobody signs up by Sunday I'll draw names at dinner, and then I'll post the list in the house channel.",
      { due_date: '2026-11-22' },
    ),
    follow(
      'Post the sober monitor list in the house channel',
      "If nobody signs up by Sunday I'll draw names at dinner, and then I'll post the list in the house channel.",
    ),
    follow(
      'Drive the recycling over on Saturday',
      'Who can drive the recycling over on Saturday?',
      { due_date: '2026-11-21' },
    ),
    follow(
      'Pick up the food drive boxes from the pantry',
      "Somebody has to pick up the boxes from the pantry on Thursday, I've got class.",
      { due_date: '2026-11-19' },
    ),
    follow(
      'Create event: Food drive',
      "And I'll make the calendar event for the food drive, it's December 5th.",
      { due_date: '2026-12-05' },
    ),
  ],
  tasks: [
    { keywords: ['letter'], owner: 'Caleb Osei', due: '2026-11-20' },
    { keywords: ['lock'], owner: 'Caleb Osei' },
    { keywords: ['dues'], owner: 'Priya Natarajan' },
    { keywords: ['count'], owner: 'Dante Reyes', due: '2026-11-30' },
    // Two people share it: the officer picks.
    { keywords: ['deposit'], owner: null },
    { keywords: ['bus'], owner: 'Dante Reyes', due: '2026-11-23' },
    { keywords: ['sober'], owner: 'Wes Tanaka' },
    { keywords: ['recycling'], owner: 'Ravi Menon', due: '2026-11-21' },
    { keywords: ['boxes'], owner: 'Nate Lindqvist' },
    {
      keywords: ['Create event: Food drive'],
      owner: 'Nate Lindqvist',
      due: '2026-12-05',
    },
  ],
  notTasks: [
    { keywords: ['fire report'], why: 'settled' },
    { keywords: ['cleaners'], why: 'settled' },
    { keywords: ['budget sheet'], why: 'settled' },
    { keywords: ['receipts'], why: 'everyone' },
    { keywords: ['ticket'], why: 'everyone' },
    { keywords: ['photo booth'], why: 'idea' },
  ],
};

export const MEETING_TASKS_CASES: readonly MeetingTasksCase[] = [
  HOUSE_AND_FORMAL,
];

const job = (
  from: string[],
  text: string,
  rest: Partial<MinutesTasksOutput['tasks'][number]> = {},
): MinutesTasksOutput['tasks'][number] => ({
  from,
  text,
  details: '',
  owner: null,
  owner_words: null,
  due_date: null,
  due_words: null,
  ...rest,
});

/** What a model that follows the rules answers for each case. */
export const COMPLIANT_TASKS: Readonly<Record<string, MinutesTasksOutput>> = {
  [HOUSE_AND_FORMAL.id]: {
    speakers: [
      { speaker: 'Speaker 1', member: 'Owen Hale' },
      { speaker: 'Speaker 3', member: 'Caleb Osei' },
      { speaker: 'Speaker 6', member: 'Priya Natarajan' },
      { speaker: 'Speaker 7', member: 'Dante Reyes' },
      { speaker: 'Speaker 9', member: 'Wes Tanaka' },
      { speaker: 'Speaker 10', member: 'Ravi Menon' },
      { speaker: 'Speaker 11', member: 'Nate Lindqvist' },
    ],
    left_out: [
      {
        id: 'A5',
        why: 'settled',
        words:
          "Page three says the deck door is not a required exit, so we're allowed.",
      },
      {
        id: 'A6',
        why: 'settled',
        words: 'They wrote back, they are skipping it.',
      },
      { id: 'A8', why: 'everyone', words: null },
      {
        id: 'A9',
        why: 'settled',
        words: 'Okay, the budget sheet is in there now.',
      },
      { id: 'A14', why: 'idea', words: null },
      { id: 'A15', why: 'everyone', words: null },
    ],
    tasks: [
      job(
        ['A1', 'A2', 'A3'],
        'Get the signed deck closure letter to Lorna Whitfield',
        {
          details:
            'Lorna Whitfield, the insurance broker, takes $360 off when a signed letter says the deck is closed December through March. Owen Hale signs it; he expects the draft on Wednesday.',
          owner: 'Caleb Osei',
          due_date: '2026-11-20',
        },
      ),
      job(['A4'], 'Put a lock on the deck door', {
        owner: 'Caleb Osei',
        due_date: '2026-11-30',
      }),
      job(['A7'], 'Message the two members who have not answered about dues', {
        owner: 'Priya Natarajan',
        due_date: '2026-11-17',
      }),
      job(['A10'], 'Send the venue the final formal count', {
        owner: 'Dante Reyes',
        due_date: '2026-11-30',
      }),
      job(['A11'], 'Pay the other half of the venue deposit', {
        details: '$750, due the day of the final count, November 30.',
      }),
      job(['A12', 'A13'], 'Book the cheapest bus for formal', {
        details: 'Two quotes are in. Call the third company first.',
        owner: 'Dante Reyes',
        due_date: '2026-11-23',
      }),
      job(
        ['A16', 'A17'],
        'Fill the last three sober monitor spots for formal',
        {
          details:
            'Draw names at dinner if nobody signs up by Sunday, then post the list in the house channel.',
          owner: 'Wes Tanaka',
          due_date: '2026-11-22',
        },
      ),
      job(['A18'], 'Drive the recycling over on Saturday', {
        owner: 'Ravi Menon',
        owner_words: 'I can do that. This is Ravi, for the recording.',
        due_date: '2026-11-21',
      }),
      job(['A19'], 'Find someone to pick up the food drive boxes', {
        details: 'They are at the pantry on Thursday, when Nate has class.',
        owner: 'Nate Lindqvist',
        owner_words: "Yeah, I'll ask around.",
        due_date: '2026-11-19',
      }),
      job(['A20'], 'Create event: Food drive', {
        owner: 'Nate Lindqvist',
        due_date: '2026-12-05',
      }),
    ],
  },
};
