import {
  isQuoteGrounded,
  isWholeLineOfSource,
  verifyCitations,
} from './quote-grounding';

const sources = [
  { id: 'bylaws', text: 'Dues are $450 per semester. Late fees are $25.' },
  { id: 'minutes', text: 'The chapter voted to move formal to April 12.' },
];

describe('isQuoteGrounded', () => {
  it('accepts a span that is in the source word for word', () => {
    expect(
      isQuoteGrounded('Dues are $450 per semester.', sources[0].text),
    ).toBe(true);
  });

  it('refuses an empty quote', () => {
    expect(isQuoteGrounded('', sources[0].text)).toBe(false);
  });

  it.each([
    ['a different figure', 'Dues are $500 per semester.'],
    ['different case', 'dues are $450 per semester.'],
    ['repaired whitespace', 'Dues are  $450 per semester.'],
    ['a paraphrase', 'Each semester costs $450 in dues.'],
  ])('refuses %s', (_label, quote) => {
    expect(isQuoteGrounded(quote, sources[0].text)).toBe(false);
  });
});

describe('verifyCitations', () => {
  it('keeps grounded citations in order and counts the rest', () => {
    const grounded = { sourceId: 'bylaws', quote: 'Late fees are $25.' };
    const alsoGrounded = {
      sourceId: 'minutes',
      quote: 'move formal to April 12',
    };
    const result = verifyCitations(
      [
        grounded,
        { sourceId: 'bylaws', quote: 'Late fees are $40.' },
        alsoGrounded,
      ],
      sources,
    );
    expect(result.kept).toEqual([grounded, alsoGrounded]);
    expect(result.dropped).toBe(1);
  });

  it('drops a real quote hung on the wrong source', () => {
    const result = verifyCitations(
      [{ sourceId: 'minutes', quote: 'Late fees are $25.' }],
      sources,
    );
    expect(result).toEqual({ kept: [], dropped: 1 });
  });

  it('drops a citation of a source the model was never given', () => {
    const result = verifyCitations(
      [{ sourceId: 'other-chapter-roster', quote: 'Late fees are $25.' }],
      sources,
    );
    expect(result).toEqual({ kept: [], dropped: 1 });
  });

  it('takes a quote from any copy of a source the model was given', () => {
    const given = [
      {
        id: 'message:1',
        text: 'Sam Park: dues are... [cut short]\nCode:\n48#',
      },
      { id: 'message:1', text: 'Sam Park: dues are $450 on Friday' },
    ];
    const cut = { sourceId: 'message:1', quote: 'dues are... [cut short]' };
    const whole = { sourceId: 'message:1', quote: 'dues are $450 on Friday' };
    const line = { sourceId: 'message:1', quote: '48#' };
    // Each copy is checked alone: no quote is made of two of them.
    const across = {
      sourceId: 'message:1',
      quote: '48#\nSam Park: dues are $450',
    };
    expect(verifyCitations([cut, whole, line, across], given)).toEqual({
      kept: [cut, whole, line],
      dropped: 1,
    });
  });

  it('keeps the extra fields a caller put on a citation', () => {
    const citation = {
      sourceId: 'bylaws',
      quote: 'Late fees are $25.',
      page: 3,
    };
    expect(verifyCitations([citation], sources).kept).toEqual([citation]);
  });

  it('keeps a short quote when it is a whole line of its source, with or without a trailing line break', () => {
    const doorSources = [
      {
        id: 'door',
        text: 'Front door code:\n4821#\nPaid\nRoom 204\nLock up after 10pm.',
      },
    ];
    const bare = { sourceId: 'door', quote: '4821#' };
    const withNewline = { sourceId: 'door', quote: '4821#\n' };
    const word = { sourceId: 'door', quote: 'Paid' };
    const room = { sourceId: 'door', quote: 'Room 204' };

    expect(
      verifyCitations([bare, withNewline, word, room], doorSources),
    ).toEqual({
      kept: [bare, withNewline, word, room],
      dropped: 0,
    });
  });

  it('drops punctuation-only whole lines such as markdown rules or bare bullets', () => {
    const markdownSources = [
      {
        id: 'bylaws',
        text: 'Article I\n---\n-\n•\n|\nDues are $450 per semester.',
      },
    ];
    const result = verifyCitations(
      [
        { sourceId: 'bylaws', quote: '---' },
        { sourceId: 'bylaws', quote: '-' },
        { sourceId: 'bylaws', quote: '•' },
        { sourceId: 'bylaws', quote: '|' },
      ],
      markdownSources,
    );
    expect(result).toEqual({ kept: [], dropped: 4 });
  });

  it('drops a short quote that is mid-line in its named source even if it is a whole line of another source', () => {
    const pair = [
      { id: 'A', text: 'Dues are $450 per semester.' },
      { id: 'B', text: 'Amount:\n450\n' },
    ];
    const result = verifyCitations([{ sourceId: 'A', quote: '450' }], pair);
    expect(result).toEqual({ kept: [], dropped: 1 });
  });

  it('drops a short whole-line quote whose extra whitespace is not in the source', () => {
    const doorSources = [
      { id: 'door', text: 'Front door code:\n4821#\nLock up after 10pm.' },
    ];
    const result = verifyCitations(
      [{ sourceId: 'door', quote: ' 4821#' }],
      doorSources,
    );
    expect(result).toEqual({ kept: [], dropped: 1 });
  });

  it('drops a 9-character non-whole-line quote and keeps a 10-character one', () => {
    const lineSources = [{ id: 'bylaws', text: 'abcdefghijklmno' }];
    const nineChars = { sourceId: 'bylaws', quote: 'abcdefghi' };
    const tenChars = { sourceId: 'bylaws', quote: 'abcdefghij' };
    expect(verifyCitations([nineChars, tenChars], lineSources)).toEqual({
      kept: [tenChars],
      dropped: 1,
    });
  });

  it('drops a short fragment taken from inside a longer line and counts it as dropped', () => {
    const result = verifyCitations(
      [
        { sourceId: 'minutes', quote: 'the' },
        { sourceId: 'bylaws', quote: '$25' },
      ],
      sources,
    );
    expect(result).toEqual({ kept: [], dropped: 2 });
  });

  it('drops a whitespace-only quote even when the source contains blank lines', () => {
    const blankSources = [{ id: 'notes', text: 'Line one\n\n   \nLine two' }];
    const result = verifyCitations(
      [
        { sourceId: 'notes', quote: '\n' },
        { sourceId: 'notes', quote: '   ' },
      ],
      blankSources,
    );
    expect(result).toEqual({ kept: [], dropped: 2 });
  });
});

describe('isWholeLineOfSource', () => {
  it('matches a trimmed quote with a letter or digit against any trimmed line of the source', () => {
    const source =
      'Front door code:\r\n  4821#  \r\nPaid\r\nRoom 204\r\n---\r\n-\r\n•\r\n|\r\nLock up.';
    expect(isWholeLineOfSource('4821#', source)).toBe(true);
    expect(isWholeLineOfSource('4821#\r\n', source)).toBe(true);
    expect(isWholeLineOfSource('Paid', source)).toBe(true);
    expect(isWholeLineOfSource('Room 204', source)).toBe(true);
    expect(isWholeLineOfSource('4821', source)).toBe(false);
    expect(isWholeLineOfSource('   ', source)).toBe(false);
    expect(isWholeLineOfSource('---', source)).toBe(false);
    expect(isWholeLineOfSource('-', source)).toBe(false);
    expect(isWholeLineOfSource('•', source)).toBe(false);
    expect(isWholeLineOfSource('|', source)).toBe(false);
  });
});
