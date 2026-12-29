import type { MinutesRosterMember, MinutesSource } from './minutes-sources';
import { saidBy, speaksForSelf, takesItOn, voicesOf } from './minutes-voices';

const member = (userId: string, name: string): MinutesRosterMember => ({
  userId,
  name,
  roles: [],
  checkedIn: true,
});
const OWEN = member('u-owen', 'Owen Price');
const CALEB = member('u-caleb', 'Caleb Ruiz');
const PRIYA = member('u-priya', 'Priya Nair');
const ROSTER = [OWEN, CALEB, PRIYA];

const recording = (text: string): MinutesSource => ({
  id: 'S1',
  kind: 'recording',
  label: 'Recording',
  standing: null,
  rank: 0,
  userId: null,
  text,
});

const whoSaid = (
  quote: string,
  lines: string[],
  claims: { speaker: string; member: string }[],
  roster = ROSTER,
) => {
  const sources = [recording(lines.join('\n'))];
  return saidBy(quote, sources, voicesOf(claims, sources, roster));
};

describe('whose voice a speaker is', () => {
  it('believes a claim the speaker introduced themselves for', () => {
    expect(
      whoSaid(
        "I'll get the lock tomorrow",
        [
          'Speaker 1: Anything on the deck?',
          'Speaker 2: Caleb here. We need a lock on that door.',
          "Speaker 2: And I'll get the lock tomorrow.",
        ],
        [{ speaker: 'Speaker 2', member: 'Caleb Ruiz' }],
      ),
    ).toBe(CALEB.userId);
  });

  it('believes a claim the speaker answered to by name', () => {
    expect(
      whoSaid(
        "I'll send the letter Sunday",
        [
          'Speaker 1: Cool. Quick order tonight. Priya, you’re up.',
          "Speaker 3: Okay so dues are in. I'll send the letter Sunday.",
        ],
        [{ speaker: 'Speaker 3', member: 'Priya Nair' }],
      ),
    ).toBe(PRIYA.userId);
  });

  it('reads a name that opens a long turn as the speaker giving it', () => {
    expect(
      whoSaid(
        "I'll put a thing in general tonight",
        [
          'Speaker 1: Five hours a week. New business.',
          "Speaker 2: Yeah, Caleb. The TV is dead. It's been dead for a month. I'll put a thing in general tonight.",
        ],
        [{ speaker: 'Speaker 2', member: 'Caleb Ruiz' }],
      ),
    ).toBe(CALEB.userId);
  });

  it('refuses a claim nothing in the recording bears out', () => {
    expect(
      whoSaid(
        "I'll get the lock tomorrow",
        [
          'Speaker 1: Anything on the deck?',
          "Speaker 2: Yeah, I'll get the lock tomorrow.",
        ],
        [{ speaker: 'Speaker 2', member: 'Caleb Ruiz' }],
      ),
    ).toBeNull();
  });

  it('refuses a name two speakers answered to equally', () => {
    expect(
      whoSaid(
        "I'll get the lock tomorrow",
        [
          'Speaker 1: Caleb, how is the deck?',
          'Speaker 2: It’s fine, he stepped out.',
          'Speaker 1: Caleb, the lock?',
          "Speaker 3: I'll get the lock tomorrow.",
        ],
        [{ speaker: 'Speaker 3', member: 'Caleb Ruiz' }],
      ),
    ).toBeNull();
  });

  it('refuses a speaker who talks about that member as someone else', () => {
    expect(
      whoSaid(
        "I'll get the lock tomorrow",
        [
          'Speaker 1: Caleb, how is the deck?',
          "Speaker 2: Caleb left early, but I'll get the lock tomorrow.",
        ],
        [{ speaker: 'Speaker 2', member: 'Caleb Ruiz' }],
      ),
    ).toBeNull();
  });

  it.each([
    'Owen here. Is Caleb here? Caleb, house.',
    'Owen here. This is Priya, our new treasurer. Caleb, house.',
  ])('knows both speakers when the first asks after someone: %s', (chair) => {
    const lines = [
      `Speaker 1: ${chair}`,
      "Speaker 2: Yeah, I'll get the lock tomorrow.",
      "Speaker 1: I'll sign the letter.",
    ];
    const claims = [
      { speaker: 'Speaker 1', member: 'Owen Price' },
      { speaker: 'Speaker 2', member: 'Caleb Ruiz' },
    ];
    expect(whoSaid("I'll get the lock tomorrow", lines, claims)).toBe(
      CALEB.userId,
    );
    expect(whoSaid("I'll sign the letter.", lines, claims)).toBe(OWEN.userId);
  });

  it('refuses a speaker who answered to two members’ names', () => {
    const lines = [
      'Speaker 1: Caleb, house.',
      'Speaker 2: The deck is fine.',
      'Speaker 1: Priya, dues.',
      "Speaker 2: I'll get the lock tomorrow.",
    ];
    for (const name of ['Caleb Ruiz', 'Priya Nair']) {
      expect(
        whoSaid("I'll get the lock tomorrow", lines, [
          { speaker: 'Speaker 2', member: name },
        ]),
      ).toBeNull();
    }
  });

  it('reads a four-hour recording of a big chapter in well under a second', () => {
    const roster = Array.from({ length: 150 }, (_, at) =>
      member(`u-${at}`, `Name${at} Last${at}`),
    );
    const text = Array.from(
      { length: 2_000 },
      (_, at) =>
        `Speaker ${at % 9}: So the next thing is the budget, and I think we are close. Name${at % 40}, what do you have?`,
    ).join('\n');
    const start = performance.now();
    voicesOf([], [recording(text)], roster);
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it('does not take a thank you as calling on someone', () => {
    expect(
      whoSaid(
        "I'll get the lock tomorrow",
        ['Speaker 1: Thanks, Priya.', "Speaker 2: I'll get the lock tomorrow."],
        [{ speaker: 'Speaker 2', member: 'Priya Nair' }],
      ),
    ).toBeNull();
  });

  it('never settles a first name two members share', () => {
    expect(
      whoSaid(
        "I'll get the lock tomorrow",
        ["Speaker 2: Caleb here. I'll get the lock tomorrow."],
        [{ speaker: 'Speaker 2', member: 'Caleb Ruiz' }],
        [...ROSTER, member('u-caleb-2', 'Caleb Stone')],
      ),
    ).toBeNull();
  });

  it('reads a transcript that already names its speakers', () => {
    expect(
      whoSaid("I'll get the lock", ["Caleb Ruiz: I'll get the lock."], []),
    ).toBe(CALEB.userId);
  });

  it('gives no owner to words two speakers both said', () => {
    expect(
      whoSaid(
        "I'll bring the speaker",
        [
          "Speaker 1: Owen here. I'll bring the speaker.",
          "Speaker 2: No, I'll bring the speaker.",
        ],
        [{ speaker: 'Speaker 1', member: 'Owen Price' }],
      ),
    ).toBeNull();
  });

  it('never reads a note-taker’s "Caleb: the lock" as Caleb speaking', () => {
    const notes: MinutesSource = {
      ...recording("Caleb Ruiz: I'll get the lock."),
      kind: 'notes',
    };
    expect(
      saidBy("I'll get the lock", [notes], voicesOf([], [notes], ROSTER)),
    ).toBeNull();
  });
});

describe('takesItOn', () => {
  it.each([
    "And I'll get the lock.",
    'Yeah, I got it.',
    'I can call them tomorrow.',
    'Let me text Howard.',
    'Yep, on it.',
    "I'm on it.",
  ])('takes "%s" as taking it on', (line) => {
    expect(takesItOn(line)).toBe(true);
  });

  it.each([
    'Somebody should get a lock.',
    "Marcus and I will handle it, I'll drive.",
    'He said Wednesday.',
    "I can't pick up the boxes on Thursday.",
    'I should not be the one doing it.',
    'There is a hole on it.',
  ])('does not take "%s" as one person taking it on', (line) => {
    expect(takesItOn(line)).toBe(false);
  });
});

describe('speaksForSelf', () => {
  it.each([
    'I want to put two cones out in front of her driveway.',
    'He said Wednesday if I call him tomorrow morning.',
    'Two more, find me after.',
  ])('hears the speaker in "%s"', (line) => {
    expect(speaksForSelf(line)).toBe(true);
  });

  it.each([
    'Somebody should call him.',
    "I'm not doing house again.",
    "I can't call him.",
    "I won't be there.",
    'Not me.',
    'Marcus and I want to do it.',
  ])('does not back a job with "%s"', (line) => {
    expect(speaksForSelf(line)).toBe(false);
  });
});
