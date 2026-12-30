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
      findEnded: jest.fn().mockResolvedValue(ended),
      deleteEnded: jest.fn(async (id: string) => {
        done.push(`words ${id}`);
        return true;
      }),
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

  it('deletes each one, then its files, then forgets it', async () => {
    const { sweep, conversations, done } = sweepOf(['a', 'b']);
    await sweep.handleEndedSharedConversationSweep();
    expect(conversations.findEnded).toHaveBeenCalledWith(
      ENDED_CONVERSATIONS_PER_RUN,
    );
    expect(done).toEqual(
      ['a', 'b'].flatMap((id) => [`words ${id}`, `files ${id}`, `row ${id}`]),
    );
  });

  it('leaves the files of one the database kept after all', async () => {
    const { sweep, conversations, done } = sweepOf(['a', 'b']);
    conversations.deleteEnded.mockResolvedValueOnce(false);
    await sweep.handleEndedSharedConversationSweep();
    expect(done).toEqual(['words b', 'files b', 'row b']);
    expect(captureException).not.toHaveBeenCalled();
  });

  it('reports one that failed, keeps it for the next day, and goes on', async () => {
    const { sweep, conversations, attachments, done } = sweepOf([
      'a',
      'b',
      'c',
    ]);
    conversations.deleteEnded.mockRejectedValueOnce(new Error('too long'));
    attachments.deleteEndedConversationFiles.mockRejectedValueOnce(
      new Error('storage is down'),
    );
    await sweep.handleEndedSharedConversationSweep();
    expect(done).toEqual(['words b', 'words c', 'files c', 'row c']);
    expect(captureException).toHaveBeenCalled();
  });
});
