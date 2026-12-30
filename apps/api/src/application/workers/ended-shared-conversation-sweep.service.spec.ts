const captureException = jest.fn();
jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: (...args: unknown[]) => captureException(...args),
}));

import {
  ENDED_CONVERSATIONS_PER_RUN,
  EndedSharedConversationSweepService,
} from './ended-shared-conversation-sweep.service';

describe('EndedSharedConversationSweepService (#9443)', () => {
  const sweepOf = (ended: string[]) => {
    const done: string[] = [];
    const conversations = {
      deleteEnded: jest.fn().mockResolvedValue(ended),
      forgetEnded: jest.fn(async (id: string) => void done.push(`row ${id}`)),
    };
    const attachments = {
      deleteEndedConversationFiles: jest.fn(
        async (id: string) => void done.push(`files ${id}`),
      ),
    };
    const sweep = new EndedSharedConversationSweepService(
      conversations as never,
      attachments as never,
    );
    return { sweep, conversations, attachments, done };
  };

  beforeEach(() => captureException.mockClear());

  it('deletes the files of each one, then forgets it', async () => {
    const { sweep, conversations, done } = sweepOf(['a', 'b']);
    await sweep.handleEndedSharedConversationSweep();
    expect(conversations.deleteEnded).toHaveBeenCalledWith(
      ENDED_CONVERSATIONS_PER_RUN,
    );
    expect(done).toEqual(['files a', 'row a', 'files b', 'row b']);
  });

  it('keeps one whose files are still stored, reports it, and goes on', async () => {
    const { sweep, attachments, done } = sweepOf(['a', 'b']);
    attachments.deleteEndedConversationFiles.mockRejectedValueOnce(
      new Error('storage is down'),
    );
    await sweep.handleEndedSharedConversationSweep();
    expect(done).toEqual(['files b', 'row b']);
    expect(captureException).toHaveBeenCalledTimes(1);
  });
});
