import {
  countNames,
  joinCounts,
  sameName,
  toldApart,
  type NamedMember,
} from './minutes-counted-names';

const MEMBERS: NamedMember[] = [
  'Tyler Novak',
  'Owen Castellanos',
  'Caleb Osei',
  'Priya Natarajan',
  'Mark Holloway',
  'Mark Reyes',
  'Pat O’Brien',
  'José Núñez',
  'May Lin',
].map((name, index) => ({ userId: `user-${index}`, name }));

describe('countNames', () => {
  it.each([
    // One name, wherever it stands in the sentence.
    ['Tyler owes $40.', ['Tyler'], 'One member owes $40.'],
    [
      'Priya called Tyler about it.',
      ['Tyler'],
      'Priya called one member about it.',
    ],
    ['Tyler’s plan is set.', ['Tyler'], 'One member’s plan is set.'],
    ['Tyler’s plan is set.', ['Tyler’s'], 'One member’s plan is set.'],
    ['  - T. Novak: $40', ['T. Novak'], '  - One member: $40'],
    ['| Tyler Novak | $40 |', ['Tyler Novak'], '| One member | $40 |'],
    // Named together, counted together.
    ['Tyler and Owen owe dues.', ['Tyler', 'Owen'], 'Two members owe dues.'],
    [
      'Call Tyler, Owen, and Caleb.',
      ['Tyler', 'Owen', 'Caleb'],
      'Call three members.',
    ],
    // Named apart, told apart; named again, not counted again.
    [
      'Tyler is behind, and Owen is on a plan.',
      ['Tyler', 'Owen'],
      'One member is behind, and another member is on a plan.',
    ],
    [
      'Tyler is behind. Priya will meet Tyler.',
      ['Tyler'],
      'One member is behind. Priya will meet that member.',
    ],
    // One person written two ways is one person.
    [
      'Tyler Novak is behind. Priya will meet Tyler.',
      ['Tyler Novak', 'Tyler'],
      'One member is behind. Priya will meet that member.',
    ],
    [
      'Tyler Novak is behind. Priya will meet Tyler.',
      ['Tyler Novak'],
      'One member is behind. Priya will meet that member.',
    ],
    [
      'Tyler and Owen are behind. Tyler and Caleb asked for time.',
      ['Tyler', 'Owen', 'Caleb'],
      'Two members are behind. One of those members and another member asked for time.',
    ],
    // The line already counts them.
    [
      'Two members (Tyler and Owen) are on plans.',
      ['Tyler', 'Owen'],
      'Two members are on plans.',
    ],
    [
      'Three members are behind: Tyler, Owen and Caleb.',
      ['Tyler', 'Owen', 'Caleb'],
      'Three members are behind.',
    ],
    [
      'The two members Tyler and Owen are behind.',
      ['Tyler', 'Owen'],
      'The two members are behind.',
    ],
    // Any other number in the line is not that count.
    [
      'As of December 2, Tyler and Owen are behind.',
      ['Tyler', 'Owen'],
      'As of December 2, two members are behind.',
    ],
    [
      'At 2:00 PM, Tyler and Owen asked for time.',
      ['Tyler', 'Owen'],
      'At 2:00 PM, two members asked for time.',
    ],
    [
      '29 members came. Still behind: Tyler.',
      ['Tyler'],
      '29 members came. Still behind: one member.',
    ],
    [
      'No one else is behind, only Tyler.',
      ['Tyler'],
      'No one else is behind, only one member.',
    ],
    // An officer with the same first name keeps their own.
    [
      'Mark Holloway set up a plan for Mark.',
      ['Mark'],
      'Mark Holloway set up a plan for one member.',
    ],
    [
      'Mark is on a plan. Mark Holloway will check in.',
      ['Mark'],
      'One member is on a plan. Mark Holloway will check in.',
    ],
    // Nor does someone who isn't a member, or a day after the name count.
    [
      'Tyler Banks from the city called about Tyler.',
      ['Tyler'],
      'Tyler Banks from the city called about one member.',
    ],
    [
      'Remind Tyler Friday about dues.',
      ['Tyler'],
      'Remind one member Friday about dues.',
    ],
    ['Call Tyler About Dues', ['Tyler'], 'Call one member About Dues'],
    [
      'May has owed $40 since May 5.',
      ['May'],
      'One member has owed $40 since May 5.',
    ],
    // A surname is never left behind, however the name was given.
    ['Pat O’Brien owes $40.', ['Pat O’Brien'], 'One member owes $40.'],
    ['Pat O’Brien owes $40.', ["Pat O'Brien"], 'One member owes $40.'],
    ["Pat O'Brien owes $40.", ['Pat'], 'One member owes $40.'],
    ['Jose Nunez owes $40.', ['José Núñez'], 'One member owes $40.'],
    // A name inside another word, and one that isn't there.
    ['Mark the Marked bills.', ['Mark'], 'One member the Marked bills.'],
    ['Priya reported on dues.', ['Tyler'], 'Priya reported on dues.'],
    // The full name for a line that has only part of it.
    ['Novak still owes $40.', ['Tyler Novak'], 'One member still owes $40.'],
    ['| Novak, T. | $40 |', ['Novak, T.'], '| One member | $40 |'],
    ['- big t owes $40', ['big t'], '- One member owes $40'],
    // Never an amount.
    ['Tyler owes $40.', ['$40', 'owes $40', ''], 'Tyler owes $40.'],
  ])('%s with %j', (line, names, counted) => {
    expect(countNames(line, names, MEMBERS)).toBe(counted);
  });

  it('takes out who another line of the same item gave away', () => {
    const also = { members: [MEMBERS[0]], others: ['Big T'] };
    const count = (line: string) => countNames(line, [], MEMBERS, also);
    expect(count('  Owner: Tyler Novak')).toBe('  Owner: one member');
    expect(count('Big T has until Friday.')).toBe(
      'One member has until Friday.',
    );
    expect(count('Priya has the form.')).toBe('Priya has the form.');
  });

  it.each([
    // The word that opens a question, beside the member called that.
    [
      'Will is behind. Will you email him?',
      ['Will'],
      'One member is behind. Will you email him?',
    ],
    [
      'Will Grant is on a plan. Will it end by May?',
      ['Will Grant'],
      'One member is on a plan. Will it end by May?',
    ],
    // Not a question, and the only place the name could be: still taken out.
    [
      'Will is behind. Will you still owe $40.',
      ['Will'],
      'One member is behind. That member you still owe $40.',
    ],
    ['Will you pay by Friday?', ['Will'], 'One member you pay by Friday?'],
    // Speech with no comma after who it was said to.
    [
      'Thanks Will. Will you’re still $200 behind, right?',
      ['Will'],
      'Thanks one member. That member you’re still $200 behind, right?',
    ],
  ])('%s with %j', (line, names, counted) => {
    const members = [...MEMBERS, { userId: 'will', name: 'Will Grant' }];
    expect(countNames(line, names, members)).toBe(counted);
  });

  it('leaves someone else who has their first name', () => {
    const also = { members: [MEMBERS[5]], others: [] };
    expect(countNames('  Owner: Mark Holloway', [], MEMBERS, also)).toBe(
      '  Owner: Mark Holloway',
    );
  });
});

describe('sameName', () => {
  it.each([
    ['Tyler', 'Tyler Novak', true],
    ['T. Novak', 'Tyler Novak', true],
    ['Novak, T.', 'Tyler Novak', true],
    ['TN', 'Tyler Novak', true],
    ['jose nunez', 'José Núñez', true],
    ['T. Banks', 'Tyler Novak', false],
    ['Owen', 'Tyler Novak', false],
    ['T', 'Tyler Novak', false],
    ['', 'Tyler Novak', false],
  ])('%s and %s: %s', (a, b, same) => {
    expect(sameName(a, b)).toBe(same);
    expect(sameName(b, a)).toBe(same);
  });
});

describe('joinCounts', () => {
  it('joins bullets that were only names, and no others', () => {
    expect(
      joinCounts(
        ['Plans', '- Tyler', '- Owen', '- One member'],
        ['Plans', '- One member', '- One member', '- One member'],
      ),
    ).toBe('Plans\n- Two members\n- One member');
  });
});

describe('toldApart', () => {
  const after = (...lines: string[]) => {
    const said: string[] = [];
    for (const line of lines)
      said.push(toldApart(line, (text) => said.includes(text)));
    return said;
  };

  it('says another member where two items would read the same', () => {
    const line = 'Meet with one member about dues';
    expect(after(line, line, line)).toEqual([
      line,
      'Meet with another member about dues',
      'Meet with a third member about dues',
    ]);
  });

  it('numbers what has no member to say it with', () => {
    const line = 'Meet with two members';
    expect(after(line, line, line)).toEqual([
      line,
      `${line} (2)`,
      `${line} (3)`,
    ]);
  });
});
