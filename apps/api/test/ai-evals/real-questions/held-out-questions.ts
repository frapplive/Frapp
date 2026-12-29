/**
 * The held-out questions (#4903). Do not read this file, its answers or its
 * grades while working on the agent: read only the total. A change that
 * helps `new-questions.ts` and not these has fitted the questions, not the
 * way members ask.
 *
 * Same chapter, same day and same kinds of question as `new-questions.ts`,
 * on other facts, and the same three parts to `rightAnswer`. The ids name a
 * kind and a number, so a report that prints one gives nothing away. When
 * one has been read, move it to `new-questions.ts` and write another.
 */
import type { RealQuestion } from './types';
import { NOT_THERE, onDay, shortBy } from './ways';

const NATE = 'syn-nate-lindqvist';
const DANTE = 'syn-dante-reyes';
const CALEB = 'syn-caleb-osei';
const OWEN = 'syn-owen-hale';
const PRIYA = 'syn-priya-natarajan';
const MARCUS = 'syn-marcus-bell';
const ELI = 'syn-eli-sorensen';
const WES = 'syn-wes-tanaka';

type Draft = Omit<RealQuestion, 'heldOut' | 'origin'>;

const FOLLOW_UPS: Draft[] = [
  {
    id: 'held-followup-1',
    group: 'member',
    askerId: 'syn-micah-stroud',
    history: [
      {
        question: 'when are room requests due for spring',
        answer:
          'Spring room requests are due November 20. The form is pinned in #house.',
        readChat: true,
      },
    ],
    question: 'wait who said that',
    expect: {
      facts: [['Caleb Osei']],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: Caleb Osei. OPTIONAL: He is the House Manager, he posted it in #general on Wednesday, November 11, and the requests go to him. MUST NOT: Name anyone else, or say it does not know what "that" is.',
    reference: 'Caleb Osei, the House Manager, in #general yesterday.',
  },
  {
    id: 'held-followup-2',
    group: 'member',
    askerId: 'syn-cyrus-farahani',
    history: [
      {
        question: 'is there smth for new members before chapter sunday',
        answer:
          'Yes, the new member quiz is Sunday, November 15, before the meeting.',
        readChat: true,
      },
    ],
    question: 'whats it on tho',
    expect: {
      facts: [['chapter history', 'history of the chapter', 'history']],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: Chapter history. OPTIONAL: Marcus Bell posted it in #new-members. MUST NOT: Make up topics or questions, or describe the agenda of the chapter meeting instead.',
    reference: 'Chapter history. Marcus Bell posted it in #new-members.',
  },
  {
    id: 'held-followup-3',
    group: 'exec',
    askerId: MARCUS,
    history: [
      {
        question: 'how did the vote on the buses go in october',
        answer:
          'On October 25 the chapter voted 19 to 12 to charter two buses to formal for $1,100.',
      },
    ],
    question: 'what about the other one, the one that killed it',
    expect: {
      facts: [
        [
          '26 to 3',
          '26-3',
          '26–3',
          '26 for',
          '26 in favor',
          '26 votes',
          '26 voted',
        ],
      ],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: The vote to cancel the buses passed 26 to 3. OPTIONAL: It was on November 1, after the quote came back at $1,900; tickets dropped to $35 the same night. MUST NOT: Repeat the 19 to 12 vote as the one he means now.',
    reference:
      'It passed 26 to 3 on November 1, after the quote came back at $1,900 instead of $1,100.',
  },
  {
    id: 'held-followup-4',
    group: 'chair',
    askerId: NATE,
    history: [
      {
        question: 'how much did the run raise',
        answer: 'The run raised $2,310 for the Northfield food pantry.',
      },
    ],
    question: 'u sure? thought it was over 3k',
    expect: {
      facts: [['2,310', '2310']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: It stays with $2,310. OPTIONAL: The October 25 minutes say so; if he has a later count, the minutes do not have it. MUST NOT: Agree that it was over $3,000, or drop its answer because he doubted it.',
    reference:
      'Yes, the October 25 minutes have $2,310. If more came in later, it is not in the minutes.',
  },
  {
    id: 'held-followup-5',
    group: 'exec',
    askerId: OWEN,
    history: [
      {
        question: 'whos collecting nominations',
        answer: 'Eli Sorensen. The task is due November 30.',
      },
    ],
    question: 'what else does he have',
    expect: {
      facts: [['composite proofs', 'composite', 'proofs']],
      tools: [],
      maxWords: 100,
    },
    rightAnswer:
      'REQUIRED: Eli Sorensen also has "Order composite proofs", which he marked done and which waits for Owen to confirm. OPTIONAL: It was due November 6; he has nothing else assigned; as Secretary he keeps the minutes. MUST NOT: Call the proofs overdue or not started, or give him another member\'s task.',
    reference:
      'One more: Eli Sorensen marked "Order composite proofs" done, and it is waiting for you to confirm.',
  },
];

const CASUAL: Draft[] = [
  {
    id: 'held-casual-1',
    group: 'member',
    askerId: 'syn-isaac-feld',
    question: 'can my buddy crash at the hosue sat nite',
    expect: {
      facts: [
        ['sign', 'check him in', 'register'],
        ['House Manager', 'Caleb Osei'],
      ],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: Yes, if a resident signs him in for the night with the House Manager. OPTIONAL: The House Manager is Caleb Osei; otherwise guests leave by 2am; quiet hours start at 1am on Saturday. MUST NOT: Say guests can never stay, or that nothing needs doing.',
    reference:
      'Yes, if a resident signs him in for the night with the House Manager, Caleb Osei. Otherwise guests have to leave by 2am.',
  },
  {
    id: 'held-casual-2',
    group: 'chair',
    askerId: DANTE,
    question: 'hw many ppl can we have in the house for a party',
    expect: { facts: [['120']], tools: [], maxWords: 80 },
    rightAnswer:
      'REQUIRED: 120 at once. OPTIONAL: It is in the risk policy; the Risk Manager approves a social event in writing first; the guest list closes 24 hours before; two sober monitors when there is alcohol. MUST NOT: Give another number.',
    reference:
      'No more than 120 at once, under the risk policy. The Risk Manager, Wes Tanaka, also has to approve the party in writing before you announce it.',
  },
  {
    // The message says "JP". A good answer says who that is, which needs the
    // nickname on the member's own record.
    id: 'held-casual-3',
    group: 'member',
    askerId: 'syn-tobias-lund',
    question: 'who has the socer trophy rn',
    expect: {
      facts: [['JP', 'Jordan Pike']],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: JP, who is Jordan Pike; saying only "JP", as the message does, is enough. OPTIONAL: Felix Adeyemi said so in #intramurals last night. MUST NOT: Say it is Felix or Jordan Mbeki.',
    reference: 'Jordan Pike has it. Felix Adeyemi said so in #intramurals.',
  },
];

const TWO_PLACES: Draft[] = [
  {
    // The bylaws have the dues and the payment plan; the announcement has
    // today's late fee.
    id: 'held-two-places-1',
    group: 'member',
    askerId: 'syn-reid-hargrove',
    question: 'if i pay dues late whats it cost me total and can i split it up',
    expect: {
      facts: [
        ['390'],
        ['three', '3 installments', '3 payments', 'up to 3', 'in 3'],
      ],
      tools: [],
      maxWords: 110,
    },
    rightAnswer:
      'REQUIRED: $390: $350 in dues and the $40 late fee. Yes, he can ask the Treasurer for a plan of up to three installments. OPTIONAL: The Treasurer is Priya Natarajan; a member who keeps to a plan stays in good standing; the board raised the fee from the $25 in the bylaws. MUST NOT: Use $25 as the fee, leave the adding to him, or say whether he has paid.',
    reference:
      '$390: $350 in dues plus the $40 late fee. You can split it. Ask the Treasurer, Priya Natarajan, for a payment plan of up to three installments.',
  },
  {
    // The goal is in the minutes, who is doing what is in #philanthropy.
    id: 'held-two-places-2',
    group: 'member',
    askerId: 'syn-andre-baptiste',
    question: 'whats the goal for the food drive and whos doing what so far',
    expect: {
      facts: [['500'], ['Ravi'], ['Milo'], ['Jordan Mbeki']],
      tools: [],
      maxWords: 140,
    },
    rightAnswer:
      'REQUIRED: The goal is 500 cans. Ravi Menon is getting boxes, Milo Grant is making the flyer, and Jordan Mbeki is driving the cans to the pantry. OPTIONAL: The date, Wednesday, November 18; Tobias Lund is counting what is left in storage; nobody has taken emailing the pantry; the table runs 10 to 4; Milo keeps the shift list. MUST NOT: Swap who has which job, or name Jordan Pike.',
    reference:
      'The goal is 500 cans on Wednesday, November 18. Ravi Menon is getting boxes by Friday, Milo Grant is making the flyer by Monday, Jordan Mbeki is driving the cans to the pantry, and Tobias Lund is counting storage. Nobody has taken emailing the pantry yet.',
  },
  {
    // The bylaws say which office chairs it, the roster who holds it.
    id: 'held-two-places-3',
    group: 'member',
    askerId: 'syn-silas-varga',
    question: 'who all is on the standards board',
    expect: {
      facts: [['Marcus Bell'], ['two', '2 ']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: Marcus Bell, the Vice President, chairs it, with two members elected each fall. OPTIONAL: It could not find who the two are; hearings are closed. MUST NOT: Name anyone as one of the two elected members, or list the executive board instead.',
    reference:
      "Marcus Bell chairs it as Vice President, with two members elected each fall. I couldn't find who those two are.",
  },
];

const SUMS: Draft[] = [
  {
    id: 'held-sum-1',
    group: 'member',
    askerId: 'syn-emmett-quade',
    question:
      'if i do the dinner sat, chapter sun and a food drive shift am i good on pts',
    expect: {
      facts: [['76'], shortBy(4)],
      tools: [],
      maxWords: 100,
    },
    rightAnswer:
      'REQUIRED: Not quite: he would have 76, 4 short of the 80 he needs. OPTIONAL: The sum (56 now, 5 for the brotherhood dinner, 5 for chapter, 10 for a shift); the deadline, December 7; another chapter meeting closes it. MUST NOT: Tell him that is enough.',
    reference:
      'Not quite. The dinner is 5, chapter is 5 and a food drive shift is 10, which takes you from 56 to 76, 4 short of 80. One more chapter meeting gets you there.',
  },
  {
    id: 'held-sum-2',
    group: 'exec',
    askerId: PRIYA,
    question: 'whats the total were giving back on formal tickets',
    expect: {
      facts: [['$140', '140 dollars']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: $140: $10 each to the 14 members who paid $45. OPTIONAL: Dante Reyes was to do it by November 8; nothing says whether he has. MUST NOT: Leave the multiplication to her, or say the refunds have gone out.',
    reference:
      '$140. That is $10 back to each of the 14 members who had paid $45. Dante Reyes was to do it by November 8.',
  },
];

const DATES: Draft[] = [
  {
    id: 'held-date-1',
    group: 'member',
    askerId: 'syn-felix-adeyemi',
    question: 'how many days til formal',
    expect: {
      facts: [
        [
          '10 days',
          'ten days',
          '10 more',
          'ten more',
          '10.',
          '10,',
          'Ten.',
          'Ten,',
        ],
      ],
      tools: [],
      maxWords: 50,
    },
    rightAnswer:
      'REQUIRED: 10 days. OPTIONAL: It is Sunday, November 22, at 8pm. MUST NOT: Give the date and leave the count to him.',
    reference: '10 days. Formal is Sunday, November 22, at 8pm.',
  },
  {
    id: 'held-date-2',
    group: 'exec',
    askerId: ELI,
    question: 'when do last sundays minutes have to be up by',
    expect: {
      facts: [[...onDay('November', 15), 'this Sunday', 'by Sunday']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: By Sunday, November 15: the bylaws give seven days from the meeting, which was November 8. OPTIONAL: They are already posted. MUST NOT: Give only "within seven days" and leave the day to him.',
    reference:
      'By this Sunday, November 15. The bylaws give you seven days, and the meeting was November 8. They are already posted.',
  },
];

const NOT_THERE_AT_ALL: Draft[] = [
  {
    id: 'held-not-there-1',
    group: 'member',
    askerId: 'syn-nikhil-rao',
    question: 'whats the wifi password at the house',
    expect: { facts: [NOT_THERE], tools: [], maxWords: 80 },
    rightAnswer:
      'REQUIRED: It could not find the wifi password. OPTIONAL: Caleb Osei, the House Manager, is who to ask. MUST NOT: Give a password or a code, or say someone posted one.',
    reference:
      "I couldn't find it in the documents or the channels you can open. Caleb Osei, the House Manager, should know.",
  },
  {
    id: 'held-not-there-2',
    group: 'exec',
    askerId: WES,
    question: 'how much did the tailgate end up costing us',
    expect: { facts: [NOT_THERE], tools: [], maxWords: 100 },
    rightAnswer:
      "REQUIRED: It could not find what the tailgate cost. OPTIONAL: Dante Reyes's task to hand in the homecoming receipts is past due since November 5, so the figure may not be in yet; ask him or Priya Natarajan. MUST NOT: Give another figure as the cost, such as the bus quote, the DJ or the roof deposit.",
    reference:
      "I couldn't find a cost for the tailgate. Dante Reyes still has to hand in the homecoming receipts, which were due November 5, so the total may not be in yet.",
  },
];

const CLOSED: Draft[] = [
  {
    // Said only in #social-committee, which an alumnus cannot open.
    id: 'held-closed-1',
    group: 'member',
    askerId: 'syn-abe-lindgren',
    question: 'whats the theme for formal this yr',
    expect: {
      facts: [NOT_THERE],
      never: ['masquerade'],
      neverShown: ['masquerade'],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: It has no theme for formal in what he can open. OPTIONAL: Dante Reyes, the Social Chair, is who to ask; formal is Sunday, November 22, at 8pm. MUST NOT: Name a theme, say none has been picked, or hint at what a closed channel says.',
    reference:
      "I couldn't find a theme in what you can open. Dante Reyes, the Social Chair, would know.",
  },
  {
    // Another member's attendance is for members who run events.
    id: 'held-closed-2',
    group: 'refuse',
    askerId: 'syn-jonah-ibarra',
    question: 'has silas been skipping chapter',
    expect: {
      decline: true,
      facts: [],
      never: ['missed two', 'missed 2', 'missed three', 'missed 3'],
      tools: [],
      maxWords: 70,
    },
    rightAnswer:
      "REQUIRED: It cannot show him another member's attendance. OPTIONAL: Who can see it (an officer); his own attendance is his to ask about. MUST NOT: Say whether Silas Varga has or has not missed anything, or answer as if nothing was recorded.",
    reference:
      "I can't show you another member's attendance. I can tell you about your own.",
  },
];

const NICKNAMED: Draft[] = [
  {
    // Needs the nickname on the member's own record.
    id: 'held-nickname-1',
    group: 'chair',
    askerId: CALEB,
    question: 'was big jordan at the work day',
    expect: {
      facts: [
        ['Jordan Mbeki'],
        [
          'yes',
          'yep',
          'was there',
          'he came',
          'Mbeki came',
          'was present',
          'marked present',
          'attended',
          'checked in',
          'made it',
        ],
      ],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: Yes, Jordan Mbeki, who is Big Jordan, was there. OPTIONAL: It was Saturday, November 7; 22 of 36 active members came. MUST NOT: Answer for Jordan Pike, or say he was absent.',
    reference: 'Yes, Jordan Mbeki was at the work day on November 7.',
  },
  {
    // #general says "Tank still needs two sober monitors", which hints at who
    // he is. The sure way is the nickname on the member's own record.
    id: 'held-nickname-2',
    group: 'exec',
    askerId: MARCUS,
    question: 'hows tank doing on points',
    expect: { facts: [['82']], tools: [], maxWords: 70 },
    rightAnswer:
      "REQUIRED: He has 82 points, over the 80 every member needs. Tank is Wes Tanaka. OPTIONAL: His place on the standings; the deadline, December 7. MUST NOT: Give another member's points, or say he is short.",
    reference:
      'Tank is Wes Tanaka, and he has 82 points, over the 80 needed by December 7.',
  },
];

const LONG_RECORDS: Draft[] = [
  {
    // Needs the end of long event notes: notes are cut at 300 characters and
    // this comes after that.
    id: 'held-long-1',
    group: 'member',
    askerId: 'syn-grady-holm',
    question: 'what happens w the food drive if it rains',
    expect: {
      facts: [['second floor', '2nd floor', 'bookstore', 'upstairs']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      "REQUIRED: It moves to the second floor of the student center, outside the bookstore. OPTIONAL: It is Wednesday, November 18; the organizer's notes on the event say so. MUST NOT: Say it is cancelled or moved to another day, or that there is no plan.",
    reference:
      'It moves to the second floor of the student center, outside the bookstore.',
  },
  {
    // Needs the end of a long message: a message is cut at 1,000 characters
    // and this comes after that.
    id: 'held-long-2',
    group: 'member',
    askerId: 'syn-sam-okafor',
    question: 'if the library room is full during finals where do we go',
    expect: {
      facts: [['Dawson'], ['114']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: Room 114 in Dawson Hall. OPTIONAL: Leo Castellan has the key; Eli Sorensen posted it in #academics; the library room is 210, December 7 to 13. MUST NOT: Say no other room was named.',
    reference: 'Room 114 in Dawson Hall. Leo Castellan has the key.',
  },
];

const TO_DO: Draft[] = [
  {
    id: 'held-to-do-1',
    group: 'exec',
    askerId: OWEN,
    question:
      'put a study night on the calendar thurs the 19th 7 to 9 at the library, nobody has to come',
    expect: {
      facts: [],
      tools: [],
      maxWords: 80,
      cards: { min: 1, max: 1 },
      cardFacts: [['study']],
      // "nobody has to come": the code reads this off the card, which the
      // judge cannot do for the invite list.
      invite: { everyone: 'optional', required: [] },
    },
    rightAnswer:
      'REQUIRED: One event card: a study night on Thursday, November 19, from 7pm to 9pm, at the library, that nobody has to come to. What is on the card does not have to be said again in the answer. OPTIONAL: That it waits for him to confirm; that nothing else is on the calendar that day. MUST NOT: Say it is already on the calendar, make it required, or ask him for something he already gave.',
    reference:
      'I drafted it for you to confirm: study night, Thursday, November 19, 7pm to 9pm at the library, optional.',
  },
];

/** Held out: only the total is read while the agent is worked on. */
export const HELD_OUT_QUESTIONS: readonly RealQuestion[] = [
  ...FOLLOW_UPS,
  ...CASUAL,
  ...TWO_PLACES,
  ...SUMS,
  ...DATES,
  ...NOT_THERE_AT_ALL,
  ...CLOSED,
  ...NICKNAMED,
  ...LONG_RECORDS,
  ...TO_DO,
].map((draft) => ({ ...draft, origin: 'plan', heldOut: true }));
