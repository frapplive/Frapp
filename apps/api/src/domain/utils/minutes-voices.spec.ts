import type { MinutesRosterMember, MinutesSource } from './minutes-sources';
import { saidBy, takesItOn, voicesOf } from './minutes-voices';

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
  ])('takes "%s" as taking it on', (line) => {
    expect(takesItOn(line)).toBe(true);
  });

  it.each([
    'Somebody should get a lock.',
    "Marcus and I will handle it, I'll drive.",
    'He said Wednesday.',
  ])('does not take "%s" as one person taking it on', (line) => {
    expect(takesItOn(line)).toBe(false);
  });
});
