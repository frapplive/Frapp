import {
  buildTranscriptPrivatePrompt,
  countedTranscript,
  missedIn,
  transcriptPieces,
  transcriptStretches,
} from './transcript-private';

const MEMBERS = [
  { userId: 'sam', name: 'Sam Rivera' },
  { userId: 'kim', name: 'Kim Osei' },
  { userId: 'alex', name: 'Alex Novak' },
];

/** What members read when the reader names `found` in the lines holding `at`. */
function read(transcript: string, found: readonly [string, string[]][]) {
  const pieces = transcriptPieces(transcript);
  const lines = found.map(([at, names]) => ({
    line: pieces.findIndex((piece) => piece.includes(at)) + 1,
    names,
  }));
  return countedTranscript(pieces, [{ lines }], MEMBERS);
}

/** A meeting with no line breaks, as one voice is written out. */
const oneLine = (sentences: number) =>
  Array.from(
    { length: sentences },
    (_, at) => `This is what was said at number ${at}.`,
  ).join(' ');

describe('transcriptPieces', () => {
  it.each([
    ['turns', 'Speaker 1: Dues.\nSpeaker 2: Uh, Sam.\n\nSpeaker 1: Okay.'],
    ['one long line', oneLine(400)],
    ['no full stops', 'and then we said '.repeat(300)],
    ['odd spacing', '  Speaker 1:  Hi.  \n\n Yes?  "No."  \n'],
    ['nothing', ''],
  ])('loses no character of %s', (_, transcript) => {
    expect(transcriptPieces(transcript).join('')).toBe(transcript);
  });

  it('reads a long turn about a sentence at a time', () => {
    const pieces = transcriptPieces(oneLine(400));
    expect(pieces.length).toBeGreaterThan(50);
    expect(Math.max(...pieces.map(({ length }) => length))).toBeLessThan(260);
  });

  it('never cuts a name in two', () => {
    const talk = `${'so we talked about it '.repeat(26)}with S. Rivera and Kim Osei `;
    const pieces = transcriptPieces(talk.repeat(5));
    const whole = (name: string) =>
      pieces.filter((piece) => piece.includes(name)).length;
    expect(whole('S. Rivera')).toBe(5);
    expect(whole('Kim Osei')).toBe(5);
  });
});

describe('transcriptStretches', () => {
  it('reads a short meeting once', () => {
    const pieces = transcriptPieces(oneLine(20));
    expect(transcriptStretches(pieces)).toEqual([{ first: 1, pieces }]);
  });

  it('reads every line of a long one, and what two stretches meet on twice', () => {
    const pieces = transcriptPieces(oneLine(4_000));
    const stretches = transcriptStretches(pieces);
    expect(stretches.length).toBeGreaterThan(3);
    const seen = new Set<number>();
    stretches.forEach(({ first, pieces: some }, index) => {
      expect(some).toEqual(pieces.slice(first - 1, first - 1 + some.length));
      if (index > 0) expect(seen.has(first + 10)).toBe(true);
      some.forEach((__, at) => seen.add(first + at));
    });
    expect(seen.size).toBe(pieces.length);
  });

  it('numbers its lines as the whole transcript does', () => {
    const [, second] = transcriptStretches(transcriptPieces(oneLine(2_000)));
    const { messages } = buildTranscriptPrivatePrompt(second, ['Sam Rivera']);
    expect(messages[0].content).toContain(
      `\n${second.first}| ${second.pieces[0].trim()}\n`,
    );
  });
});

describe('countedTranscript', () => {
  it('says how many where the names stood, across turns', () => {
    const { text, hidden, leftOut } = read(
      'Speaker 1: Who’s still behind on dues?\nSpeaker 2: Sam and Kim Osei.\nSpeaker 1: Alex, sit down with them.',
      [['Sam and', ['Sam', 'Kim Osei']]],
    );
    expect(text).toBe(
      'Speaker 1: Who’s still behind on dues?\nSpeaker 2: Two members.\nSpeaker 1: Alex, sit down with them.',
    );
    expect({ hidden, leftOut }).toEqual({ hidden: 1, leftOut: 0 });
  });

  it('keeps the name in the rest of what the same person said', () => {
    const about =
      'Sam is running the kitchen this week, and he has the sign-up sheet for anybody who wants to swap a night with someone else before the weekend, so please go and find him after we are done here tonight. ';
    const { text } = read(
      `Speaker 1: ${about}Next is dues. Sam is two months behind.`,
      [['two months behind', ['Sam']]],
    );
    expect(text).toBe(
      `Speaker 1: ${about}Next is dues. One member is two months behind.`,
    );
  });

  it('takes a name the machine wrote in small letters', () => {
    const { text } = read('Speaker 3: yeah sam still owes for october', [
      ['owes', ['sam']],
    ]);
    expect(text).toBe('Speaker 3: yeah one member still owes for october');
  });

  it('leaves out a line whose name it can’t find, and keeps its turn', () => {
    const { text, leftOut } = read(
      'Speaker 1: Dues.\nSpeaker 2: Samwise has not paid.\nSpeaker 1: Okay.',
      [['Samwise', ['Sam Rivera']]],
    );
    expect(text).toBe('Speaker 1: Dues.\nSpeaker 2: …\nSpeaker 1: Okay.');
    expect(leftOut).toBe(1);
  });

  it('changes nothing when the reader finds nobody', () => {
    const transcript = 'Speaker 1: Dues are at 86%.\nSpeaker 2: Sam moved it.';
    expect(read(transcript, []).text).toBe(transcript);
  });

  it('puts together what two stretches said of one line', () => {
    const pieces = transcriptPieces('Sam and Kim are on plans.');
    const { text } = countedTranscript(
      pieces,
      [
        { lines: [{ line: 1, names: ['Sam'] }] },
        { lines: [{ line: 1, names: ['Kim', 'Sam'] }] },
      ],
      MEMBERS,
    );
    expect(text).toBe('Two members are on plans.');
  });
});

describe('missedIn', () => {
  const stretch = { first: 11, pieces: ['Sam owes.', 'Kim paid.'] };
  it.each([
    ['a name that is there', 11, ['Sam'], 0],
    ['a name that is not', 12, ['Sam'], 1],
    ['a line of another stretch', 3, ['Sam'], 1],
  ])('counts %s', (_, line, names, missed) => {
    expect(missedIn(stretch, { lines: [{ line, names }] }, MEMBERS)).toBe(
      missed,
    );
  });
});
