import { chatPushPreview, withMentionsRead } from './chat-push-preview';

const TOKEN =
  'https://app.frapp.live/activity?task=0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';

describe('chatPushPreview', () => {
  it('reads a task mention as "a task", never its address or title (#6485)', () => {
    expect(chatPushPreview({ content: `can you ${TOKEN}?` })).toBe(
      'can you a task?',
    );
  });

  it('reads an event and a document as their neutral words too (#6843)', () => {
    const id = '0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';
    expect(
      chatPushPreview({
        content: `be at https://app.frapp.live/events?event=${id} and read https://app.frapp.live/documents?document=${id}.`,
      }),
    ).toBe('be at an event and read a document.');
  });

  it('reads one in a forward’s copy the same way', () => {
    expect(
      chatPushPreview({ content: '', forwarded_from: { content: TOKEN } }),
    ).toBe('Forwarded: a task');
  });
});

describe('chatPushPreview for a reader who may see the event (#8816)', () => {
  const seen = '0b8c7a52-1f0e-4c4a-9d55-1d2b3c4d5e6f';
  const other = '11111111-2222-4333-8444-555555555555';
  const at = (id: string) => `https://app.frapp.live/events?event=${id}`;
  const line = '"#1 Chapter" — Monday, November 9, 3–4 PM';
  const events = new Map([[seen, { name: '#1 Chapter', line }]]);

  it('names it inside other words, and only it', () => {
    expect(
      chatPushPreview(
        { content: `bring snacks to ${at(seen)}, not ${at(other)}` },
        { events },
      ),
    ).toBe('bring snacks to #1 Chapter, not an event');
  });

  it("says the event's line when the mention is the whole message", () => {
    expect(chatPushPreview({ content: ` ${at(seen)} ` }, { events })).toBe(
      line,
    );
    expect(chatPushPreview({ content: at(other) }, { events })).toBe(
      'an event',
    );
  });

  it('reads a forward’s copy the same way, and a withheld one not at all', () => {
    const row = { content: '', forwarded_from: { content: at(seen) } };
    expect(chatPushPreview(row, { events })).toBe(`Forwarded: ${line}`);
    expect(chatPushPreview(row, { events, withholdForwarded: true })).toBe(
      'Forwarded a message',
    );
  });

  it('says a card’s event as it is now, on the reader’s clock', () => {
    const payload = { event_id: seen, name: 'Old name' };
    const card = {
      kind: 'event',
      payload,
      content: 'Jane scheduled "Old name" — Nov 8, 2026, 8:00 PM UTC at Hall',
    };
    expect(chatPushPreview(card, { events })).toBe(`Jane scheduled ${line}`);
    // A reader it isn't loaded for gets the one text everyone can use.
    expect(chatPushPreview(card)).toBe(card.content);
  });

  it('leaves a note typed over a card alone', () => {
    const note = 'bring "Old name" — the banner';
    expect(
      chatPushPreview(
        {
          kind: 'event',
          payload: {
            event_id: seen,
            name: 'Old name',
            content_is_label: false,
          },
          content: note,
        },
        { events },
      ),
    ).toBe(note);
  });

  it('never names a task that shares its id with an event', () => {
    expect(
      withMentionsRead(
        `do https://app.frapp.live/activity?task=${seen}`,
        events,
      ),
    ).toBe('do a task');
  });
});

describe("chatPushPreview on the API's own origin (#7609)", () => {
  const doc =
    'https://app.staging.frapp.live/documents?document=11111111-2222-4333-8444-555555555555';
  const saved = process.env.APP_URL;
  afterEach(() => {
    if (saved === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = saved;
  });

  it('reads a document linked on APP_URL as "a document"', () => {
    process.env.APP_URL = 'https://app.staging.frapp.live';
    expect(chatPushPreview({ content: `see ${doc}` })).toBe('see a document');
  });

  it("leaves another origin's address as written", () => {
    delete process.env.APP_URL;
    expect(chatPushPreview({ content: `see ${doc}` })).toBe(`see ${doc}`);
  });
});
