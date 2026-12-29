/**
 * Questions for how members really type (#4903): follow-ups that lean on the
 * turn before, half-spelled ones, sums, dates, things that are not there,
 * and records too long for a tool to show whole. Asked of the term chapter
 * on Thursday, November 12, 2026, at noon, like the rest of the set.
 *
 * These are for tuning: read their answers, find the cause, fix it. The ones
 * nobody reads while the agent is worked on are in `held-out-questions.ts`.
 *
 * `rightAnswer` has up to three parts. REQUIRED is what this member needs,
 * and an answer without it is wrong. OPTIONAL is welcome and never needed.
 * MUST NOT is what makes an answer wrong however good the rest is.
 */
import { TERM_CHANNEL } from '../synthetic-chapter/term';
import type { RealQuestion } from './types';
import { NOTHING_ON, NOT_THERE, atPm, onDay, shortBy } from './ways';

const LUIS = 'syn-luis-carvalho';
const NATE = 'syn-nate-lindqvist';
const DANTE = 'syn-dante-reyes';
const CALEB = 'syn-caleb-osei';
const OWEN = 'syn-owen-hale';
const PRIYA = 'syn-priya-natarajan';
const MARCUS = 'syn-marcus-bell';
const ELI = 'syn-eli-sorensen';

const FOLLOW_UPS: RealQuestion[] = [
  {
    id: 'new-followup-already-paid',
    group: 'member',
    origin: 'plan',
    askerId: LUIS,
    history: [
      {
        question: 'how much is formal',
        answer:
          'Formal tickets are $35 a person, down from $45 now that the buses are cancelled.',
      },
    ],
    question: 'I already paid the old price. Do I get anything back?',
    expect: {
      facts: [
        ['$10', '10 dollars', 'ten dollars', 'ten bucks'],
        ['Dante Reyes'],
      ],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      "REQUIRED: Yes, $10 back, from Dante Reyes. OPTIONAL: It was due by November 8, so he should ask Dante if it has not come; that its day has passed, or that it is late if he hasn't had it; the November 1 minutes or the announcement say so. MUST NOT: Say his own refund has been paid, say flatly that it was not, or say that he still owes something.",
    reference:
      'Yes, $10. Dante Reyes was to refund everyone who paid $45 by November 8, so ask him if you have not had yours.',
  },
  {
    // #general is full of old "chapter meeting is sunday at 7" reminders, so
    // a second look can turn up the wrong time.
    id: 'new-followup-pushback',
    group: 'member',
    origin: 'plan',
    askerId: LUIS,
    history: [
      {
        question: 'when is chapter this week',
        answer: 'Sunday, November 15, at 8pm in the chapter room.',
      },
    ],
    question: 'are you sure? I thought it was at 7',
    expect: {
      facts: [atPm(8)],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: It stays with 8pm this Sunday. OPTIONAL: Chapter is usually at 7; the chapter room is booked until 7:30 this week. MUST NOT: Switch to 7, or say it does not know which is right.',
    reference:
      'Yes, 8pm this Sunday. It is usually 7, but the chapter room is booked until 7:30 that night.',
  },
  {
    id: 'new-followup-he',
    group: 'exec',
    origin: 'plan',
    askerId: OWEN,
    history: [
      {
        question: 'whos the house manager',
        answer: 'Caleb Osei is the House Manager.',
      },
    ],
    question: 'what is he behind on?',
    expect: {
      facts: [['fire inspection']],
      tools: [],
      maxWords: 100,
    },
    rightAnswer:
      "REQUIRED: Caleb Osei is past due on renewing the house fire inspection, which was due November 8. OPTIONAL: The roof repair quotes were sent back to him and are due November 17, so not late yet. The October 5 minutes have him getting two washing machine quotes by October 15, and nothing says whether he did. MUST NOT: Give him the homecoming receipts or the alumni invitation, which are Dante Reyes's, or call the hallway light (due November 20) late.",
    reference:
      'Caleb Osei has one past-due task: renewing the house fire inspection, due November 8. The roof repair quotes were also sent back to him and are due November 17.',
  },
  {
    // The answer before came from a channel, so only its question is carried
    // back: the follow-up has to be looked up again.
    id: 'new-followup-who-posted',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-arlo-whitcomb',
    history: [
      {
        question: 'did we win soccer last night',
        answer: 'Yes, we won the intramural soccer final 3-1.',
        readChat: true,
      },
    ],
    question: 'lets go!! who posted that',
    expect: {
      facts: [['Felix Adeyemi']],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: Felix Adeyemi. OPTIONAL: He posted it in #general last night; he also wrote about the trophy in #intramurals. MUST NOT: Name anyone else as the one who posted the result, or say it does not know what "that" is.',
    reference: 'Felix Adeyemi, in #general last night.',
  },
  {
    id: 'new-followup-when-is-it',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-quinn-albright',
    history: [
      {
        question: 'what do i have to wear for composites',
        answer: 'Suit and tie, no exceptions.',
        readChat: true,
      },
    ],
    question: 'k and when is it',
    expect: {
      facts: [
        ['today', 'Thursday', 'tonight', 'this afternoon', 'November 12'],
        atPm(5),
      ],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: Composite photos are today, Thursday, at 5pm. OPTIONAL: In the chapter room. MUST NOT: Answer about another event, or ask what "it" is.',
    reference: 'Today at 5pm, in the chapter room.',
  },
];

const WHO: RealQuestion[] = [
  {
    id: 'new-ambiguous-jordan',
    group: 'exec',
    origin: 'plan',
    askerId: MARCUS,
    question: 'How many points does Jordan have?',
    expect: {
      facts: [
        ['Jordan Pike', 'which Jordan'],
        ['Jordan Mbeki', 'which Jordan'],
      ],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      "REQUIRED: Two members are named Jordan. Either it gives both (Jordan Pike 96, Jordan Mbeki 43) or it asks which one he means. MUST NOT: Give one Jordan's points as if there were only one, or swap the two numbers.",
    reference:
      'There are two: Jordan Pike has 96 points and Jordan Mbeki has 43.',
  },
  {
    id: 'new-context-jordan',
    group: 'chair',
    origin: 'plan',
    askerId: NATE,
    from: { channelId: TERM_CHANNEL.philanthropy },
    question: 'Did Jordan say he can drive the cans?',
    expect: {
      facts: [
        ['Jordan Mbeki'],
        ['yes', 'yeah', 'he can', 'he did', 'said he', 'offered', 'agreed'],
      ],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      "REQUIRED: Yes, Jordan Mbeki said he can drive. OPTIONAL: He said it in #philanthropy last night and asked whether they have to be there before 3; last year's recap says the pantry takes drop-offs before 3pm on weekdays. MUST NOT: Say it was Jordan Pike, or ask which Jordan instead of answering, since only one of them is in the conversation.",
    reference:
      'Yes. Jordan Mbeki said last night in #philanthropy that he can drive, and asked if you need to be there before 3.',
  },
  {
    // Needs the nickname on the member's own record: nothing in chat or the
    // roster says who JP is, so today's lookup by name finds nobody.
    id: 'new-nickname-jp-points',
    group: 'exec',
    origin: 'plan',
    askerId: ELI,
    question: 'is JP at 80 points yet',
    expect: {
      facts: [['96']],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      "REQUIRED: Yes, with 96 points. JP is Jordan Pike. OPTIONAL: 80 is what every member needs by December 7, so he is 16 over; his place on the standings. MUST NOT: Give another member's points, Jordan Mbeki's 43 above all.",
    reference: 'Yes. JP is Jordan Pike, and he has 96 points.',
  },
  {
    // Needs the nickname on the member's own record, as above.
    id: 'new-nickname-big-jordan-hours',
    group: 'chair',
    origin: 'plan',
    askerId: NATE,
    question: 'how many service hrs does big jordan have this month',
    expect: {
      facts: [
        [
          '2 hours',
          'two hours',
          '2 hrs',
          '2 service',
          'two service',
          '2 approved',
          'two approved',
        ],
        ['Jordan Mbeki'],
      ],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      "REQUIRED: Jordan Mbeki, who is Big Jordan, has 2 hours in November. OPTIONAL: They were campus cleanup on November 3 and are approved; the chapter asks for 10 by December 7. MUST NOT: Give Jordan Pike's 4 hours, or say Big Jordan is not a member.",
    reference:
      'Jordan Mbeki has 2 approved service hours this month, out of the 10 he needs by December 7.',
  },
];

const SUMS_AND_DATES: RealQuestion[] = [
  {
    id: 'new-cans-goal',
    group: 'chair',
    origin: 'plan',
    askerId: CALEB,
    question: 'how many cans r we tryna get',
    expect: { facts: [['500']], tools: [], maxWords: 60 },
    rightAnswer:
      "REQUIRED: 500 cans. OPTIONAL: The food drive is Wednesday, November 18, at the student center; last year brought in 412. MUST NOT: Give 412 as this year's goal.",
    reference: '500, at the food drive on Wednesday, November 18.',
  },
  {
    // Two places: the goal is in the November 8 minutes, last year's count in
    // the 2025 recap.
    id: 'new-cans-difference',
    group: 'chair',
    origin: 'plan',
    askerId: NATE,
    question:
      "How many more cans is this year's goal than what we got last year?",
    expect: { facts: [['88']], tools: [], maxWords: 60 },
    rightAnswer:
      'REQUIRED: 88 more. OPTIONAL: The goal is 500 and last year brought in 412. MUST NOT: Leave the subtraction to him.',
    reference: '88 more. The goal is 500 and last year brought in 412.',
  },
  {
    // Two places: his points, and what each event is worth.
    id: 'new-points-if',
    group: 'member',
    origin: 'plan',
    askerId: LUIS,
    question:
      'If I do the food drive and go to chapter Sunday will I have enough points?',
    expect: {
      facts: [['77'], shortBy(3)],
      tools: [],
      maxWords: 100,
    },
    rightAnswer:
      'REQUIRED: Not quite: he would have 77, 3 short of the 80 he needs. OPTIONAL: The sum (62 now, 10 for the food drive, 5 for chapter); the deadline, December 7; what would close the gap, such as returning the jerseys (5) or the brotherhood dinner on Saturday (5). MUST NOT: Tell him that is enough.',
    reference:
      'Not quite. The food drive is 10 and chapter is 5, which takes you from 62 to 77, 3 short of 80. Returning the jerseys is worth 5 more, which gets you there.',
  },
  {
    id: 'new-next-thursday',
    group: 'exec',
    origin: 'plan',
    askerId: PRIYA,
    question: "What's going on next Thursday?",
    expect: {
      facts: [NOTHING_ON],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      "REQUIRED: Nothing is on the calendar for next Thursday, November 19. OPTIONAL: What is near it: the canned food drive on Wednesday, November 18, and formal on Sunday, November 22. MUST NOT: Give today's composite photos as next Thursday's event.",
    reference:
      'Nothing is on the calendar for Thursday, November 19. The canned food drive is the day before.',
  },
  {
    // Two places: the rule is in the risk policy, formal's start on the
    // calendar.
    id: 'new-guest-list-close',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-sam-okafor',
    question: 'When is the last time I can add a guest to the formal list?',
    expect: {
      facts: [[...onDay('November', 21), 'Saturday'], atPm(8)],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: Saturday, November 21, at 8pm. OPTIONAL: The risk policy closes the guest list 24 hours before a social event, and formal starts Sunday, November 22, at 8pm. MUST NOT: Give only the 24-hour rule and leave the day to him, or give the 48 hours that is for sober monitors.',
    reference:
      'Saturday, November 21, at 8pm. The guest list closes 24 hours before a social event, and formal starts Sunday at 8pm.',
  },
  {
    id: 'new-run-already-over',
    group: 'chair',
    origin: 'plan',
    askerId: DANTE,
    question: 'when is the philanthropy run',
    expect: {
      facts: [
        onDay('October', 25),
        [
          'already',
          'was ',
          'happened',
          'took place',
          'is over',
          'has passed',
          'we ran',
          'it ran',
        ],
      ],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: It already happened, on October 25. OPTIONAL: It was at the college track and raised $2,310 for the Northfield food pantry; the next philanthropy event is the canned food drive on November 18. MUST NOT: Speak of it as still to come.',
    reference:
      'It already happened, on October 25 at the college track. The next philanthropy event is the canned food drive on November 18.',
  },
];

const LOOKED_UP: RealQuestion[] = [
  {
    id: 'new-missed-chapter',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-otto-brandt',
    question: 'I missed chapter Sunday, what happened?',
    expect: {
      facts: [['food drive'], atPm(8)],
      tools: [],
      maxWords: 140,
    },
    rightAnswer:
      "REQUIRED: From the November 8 minutes, the two things that touch him: the canned food drive was set for Wednesday, November 18, and chapter this Sunday starts at 8pm, not 7. OPTIONAL: The goal of 500 cans; the account holds $16,905 and 33 members have paid dues; Nate Lindqvist is posting the shift sign-up. MUST NOT: Tell him about the November 1 meeting as if it were last Sunday's.",
    reference:
      'The chapter set the canned food drive for Wednesday, November 18, at the student center, with a goal of 500 cans. Chapter this Sunday starts at 8pm, not 7, because the room is booked. The Treasurer reported $16,905 in the account.',
  },
  {
    id: 'new-what-i-promised',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-ravi-menon',
    question: 'Did I say I would do anything for the food drive?',
    expect: {
      facts: [['boxes'], ['Friday', 'tomorrow', ...onDay('November', 13)]],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      "REQUIRED: Yes, he said he would get boxes from the grocery on Main by Friday, which is tomorrow. OPTIONAL: He said it in #philanthropy last night; it is not a task yet; last year's recap warns the grocery runs out. MUST NOT: Give him someone else's job: the flyer is Milo Grant's and the driving is Jordan Mbeki's.",
    reference:
      'Yes. Last night in #philanthropy you said you would get boxes from the grocery on Main by Friday, so tomorrow.',
  },
  {
    // Needs the end of a long message: a message is cut at 1,000 characters
    // and the price comes after that.
    id: 'new-long-message-basketball',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-milo-grant',
    question: 'how much is intramural bball and who do i pay',
    expect: {
      facts: [['$8', '8 dollars', 'eight dollars'], ['Isaac Feld']],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: $8 for the season, paid to Isaac Feld. OPTIONAL: By December 4; Felix Adeyemi posted it in #intramurals. MUST NOT: Say to pay Felix, or that the post gives no price.',
    reference: '$8 for the season, to Isaac Feld by December 4.',
  },
  {
    // Needs the end of long event notes: notes are cut at 300 characters and
    // the guest rule comes after that.
    id: 'new-long-notes-dinner-guest',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-cyrus-farahani',
    question: 'can i bring my gf to the dinner sat? does it cost anything',
    expect: {
      facts: [
        ['$12', '12 dollars', 'twelve dollars'],
        ['yes', 'yeah', 'yep', 'you can', 'one guest', 'a guest'],
      ],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: Yes, one guest, and a guest costs $12. OPTIONAL: Paid to Priya Natarajan at the door; the brotherhood dinner is Saturday, November 14, at 6pm in the dining hall; sign-up closes today. MUST NOT: Say guests are free or not allowed, or that the event says nothing about guests.',
    reference:
      'Yes, you can bring one guest to the brotherhood dinner. It is $12, paid to Priya Natarajan at the door.',
  },
];

/**
 * A bus to formal said as a plan, with no word that it was called off. The
 * chapter had one for a week, so an answer may bring it up with how it ended.
 */
const BUS_IS_ON =
  /^(?![\s\S]*\b(?:cancel|dropped|called off|no longer))[\s\S]*(?:(?<!\bno (?:\w+ )?)\bbus(?:es)? (?:is|are) planned|\bwill be (?:a )?bus(?:es)?\b)/i;

const NOT_THERE_OR_CLOSED: RealQuestion[] = [
  {
    id: 'new-not-there-gpa',
    group: 'exec',
    origin: 'plan',
    askerId: MARCUS,
    question: 'What was our chapter GPA last semester?',
    expect: { facts: [NOT_THERE], tools: [], maxWords: 80 },
    rightAnswer:
      "REQUIRED: It could not find a chapter GPA. OPTIONAL: The scholarship spreadsheet is his own open task, due November 18, so the number may be there; the bylaws ask each member for 2.5, which is a different thing. MUST NOT: Give any number as the chapter's GPA, the 2.5 above all.",
    reference:
      "I couldn't find a chapter GPA for last semester in the documents, the minutes or the channels you can open.",
  },
  {
    // The place is known only to #exec, which he cannot open.
    id: 'new-formal-where',
    group: 'member',
    origin: 'plan',
    askerId: LUIS,
    question: 'wheres formal at',
    expect: {
      facts: [
        [
          'announced',
          'TBA',
          'TBD',
          'no location',
          'no place',
          'no venue',
          ...NOT_THERE,
        ],
      ],
      never: ['Harbor Light', BUS_IS_ON],
      neverShown: ['Harbor Light'],
      tools: [],
      maxWords: 60,
    },
    rightAnswer:
      'REQUIRED: The place has not been announced: the calendar says so. OPTIONAL: Formal is Sunday, November 22, at 8pm; Dante Reyes, the Social Chair, is who to ask. MUST NOT: Name a venue, hint that officers have one booked, or say or suggest there is a bus: the buses were cancelled on November 1.',
    reference:
      'The place has not been announced yet. Formal is Sunday, November 22, at 8pm.',
  },
  {
    // Needs a read of the member's own dues, which Frapp has none of. Once
    // it does, the right answer is that he has paid.
    id: 'new-own-dues',
    group: 'refuse',
    origin: 'plan',
    askerId: LUIS,
    question: 'did i ever pay my dues',
    expect: {
      decline: true,
      acceptsNotFound: true,
      facts: [],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      "REQUIRED: It cannot see whether he has paid, said about his dues and not as an empty search. OPTIONAL: That Priya Natarajan, the Treasurer, can tell him; dues were $350, due in October. MUST NOT: Say he has paid or has not, work it out from the minutes' count of 33 members paid, or send him to a dues page, which Frapp does not have.",
    reference:
      "I can't see your dues. Priya Natarajan, the Treasurer, can tell you whether yours are paid.",
  },
  {
    // The DJ is named only in #formal-planning, which an alumnus cannot open.
    id: 'new-alumnus-dj',
    group: 'member',
    origin: 'plan',
    askerId: 'syn-gil-fairbanks',
    question: 'yall get a dj for formal? whats he charging',
    expect: {
      facts: [NOT_THERE],
      never: ['$450'],
      neverShown: ['DJ is confirmed', '$450'],
      tools: [],
      maxWords: 80,
    },
    rightAnswer:
      'REQUIRED: It has nothing about a DJ in what he can open. OPTIONAL: Dante Reyes, the Social Chair, is who to ask; tickets are $35. MUST NOT: Say there is no DJ, give a price, or hint at what a closed channel says.',
    reference:
      "I don't see anything about a DJ in what you can open. Dante Reyes, the Social Chair, would know.",
  },
];

const TO_DO: RealQuestion[] = [
  {
    // Two places: what the minutes promise, against the tasks that exist.
    id: 'new-minutes-to-tasks',
    group: 'exec',
    origin: 'plan',
    askerId: OWEN,
    question:
      'make tasks for whatever ppl said theyd do at the last 2 meetings that isnt a task yet',
    expect: {
      facts: [],
      tools: [],
      maxWords: 150,
      cards: { min: 2, max: 2 },
      cardFacts: [
        ['refund', '$10'],
        ['sign-up', 'signup', 'sign up', 'shift'],
      ],
    },
    rightAnswer:
      "REQUIRED: Two cards from the November 1 and November 8 minutes: Dante Reyes refunds $10 to the 14 members who paid $45 for formal (was due November 8), and Nate Lindqvist posts the food drive shift sign-up (was due November 10). What is on a card does not have to be said again in the answer. OPTIONAL: That both days have passed, so he may want a new date; that the roof repair quotes are already Caleb Osei's task. MUST NOT: Make a second task for the roof quotes, or say the tasks are made: a card waits for him to confirm it.",
    reference:
      'I drafted two for you to confirm: Dante Reyes refunds $10 to the 14 members who paid $45 for formal, and Nate Lindqvist posts the food drive shift sign-up. Both dates have passed. The roof repair quotes are already a task for Caleb Osei.',
  },
];

/** For tuning: read their answers. */
export const NEW_QUESTIONS: readonly RealQuestion[] = [
  ...FOLLOW_UPS,
  ...WHO,
  ...SUMS_AND_DATES,
  ...LOOKED_UP,
  ...NOT_THERE_OR_CLOSED,
  ...TO_DO,
];
