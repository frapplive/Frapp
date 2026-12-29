import { howItFinishes } from './minutes-finished';

/**
 * What finishes a follow-up in the room and what only sounds like it. The
 * lines are the ordinary ways people say each (Paul, 2026-12-28: "make sure
 * it doesn't suggest tasks that get dealt with within the meeting").
 */
describe('howItFinishes', () => {
  it.each([
    'Done.',
    'Yep, done.',
    'Just did.',
    'Already did.',
    'Sent it.',
    "It's sent.",
    'All set.',
    'I just texted them.',
    'I just texted them, they are skipping it.',
    'They wrote back, they are skipping it.',
    'I texted them and they said they will skip it.',
    'I already approved it with them.',
    'Speaker 4: We already paid that last week.',
    'Wes ordered the pizza already, I booked it.',
    'That is taken care of.',
    "It's been fixed.",
    'They already know.',
  ])('is done: %s', (line) => {
    expect(howItFinishes(line)).toBe('done');
  });

  it.each([
    "We don't need to, they're off this week.",
    "Let's not do that.",
    "We're not going to do that.",
    "Never mind, you don't have to.",
    'No need, the house has two.',
    'We decided against it.',
    'Forget it.',
  ])('is called off: %s', (line) => {
    expect(howItFinishes(line)).toBe('done');
  });

  it.each([
    'Okay, the budget sheet is in there now.',
    'The boxes are here.',
    'The bus is booked.',
    "Page three says the deck door is not a required exit, so we're allowed.",
    "I've got it open right here. Page three says the deck door is not a required exit, so we're allowed.",
  ])('says how it stands: %s', (line) => {
    expect(howItFinishes(line)).toBe('stands');
  });

  it.each([
    'Page three says the deck door is not a required exit.',
    'The pizza was really good.',
  ])('only states something: %s', (line) => {
    expect(howItFinishes(line)).toBe('answers');
  });

  it.each([
    // A promise.
    'I can do that.',
    'Yeah, I got it, no problem.',
    "I've got it, no worries.",
    "I'm on it, no worries.",
    "I'd be happy to do it.",
    "I'll text the cleaners.",
    "I'll get it done by Friday.",
    "We'll have it sent by Friday.",
    'I will write it and have it done by Friday.',
    "Never mind, I'll do it.",
    "I sent the first one, I'll send the second tomorrow.",
    // Not yet, or only if.
    'Nobody has called them yet.',
    "I haven't sent it.",
    "It isn't done.",
    'Once that is done we can move on.',
    "You don't have to do it tonight.",
    // Asking.
    'Is it done?',
    'Can you have that sent by Friday?',
    'It needs to be done.',
    'Make sure it is paid.',
    'Remind me after the meeting.',
    // A vote on the work.
    'That passes, the porch gets fixed.',
    'We approved the repair.',
    'All in favor of fixing the porch?',
    // Assent and pleasantries.
    'Yeah.',
    'Okay, sounds good.',
    'Perfect.',
    '',
  ])('finishes nothing: %s', (line) => {
    expect(howItFinishes(line)).toBeNull();
  });
});
