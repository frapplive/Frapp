import { chatPushPreview } from './chat-push-preview';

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
