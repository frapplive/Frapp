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
