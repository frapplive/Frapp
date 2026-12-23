import type {
  SuggestionRow,
  SuggestionViewer,
} from '#domain/entities/suggestion.entity';
import type { ISuggestionRepository } from '#domain/repositories/suggestion.repository.interface';
import type { NotificationService } from './notification.service';
import { SuggestionTeamService } from './suggestion-team.service';
import type { SuggestionService } from './suggestion.service';

const team: SuggestionViewer = {
  chapterId: 'chapter-team',
  userId: 'user-team',
  team: true,
};
const member: SuggestionViewer = { ...team, team: false };

const target = {
  id: 'suggestion-1',
  chapter_id: 'chapter-a',
  author_id: 'writer',
  title: 'Pin messages in a channel',
  state: 'open',
} as SuggestionRow;

function setup(state: SuggestionRow['state'] = 'open') {
  const repo = {
    addComment: jest.fn().mockResolvedValue(undefined),
    setState: jest.fn().mockResolvedValue(undefined),
    merge: jest.fn().mockResolvedValue(true),
    audience: jest.fn().mockResolvedValue([]),
  };
  const board = {
    target: jest.fn().mockResolvedValue({ ...target, state }),
    read: jest.fn().mockResolvedValue({ id: 'suggestion-1' }),
    record: jest.fn(),
  };
  const notifications = { notifyMembers: jest.fn().mockResolvedValue({}) };
  const service = new SuggestionTeamService(
    repo as unknown as ISuggestionRepository,
    board as unknown as SuggestionService,
    notifications as unknown as NotificationService,
  );
  return { service, repo, board, notifications };
}

/** The notice is sent after the answer. */
const settled = () => new Promise((resolve) => setImmediate(resolve));

describe('SuggestionTeamService', () => {
  it.each([
    [
      'answer',
      (s: SuggestionTeamService) => s.answer(member, 'suggestion-1', 'Soon'),
    ],
    [
      'set a state',
      (s: SuggestionTeamService) =>
        s.setState(member, 'suggestion-1', 'building'),
    ],
    [
      'merge',
      (s: SuggestionTeamService) => s.merge(member, 'suggestion-1', 'other'),
    ],
    [
      'remove one',
      (s: SuggestionTeamService) => s.remove(member, 'suggestion-1'),
    ],
  ])('nobody else can %s', async (_name, call) => {
    const { service, repo, board } = setup();
    await expect(call(service)).rejects.toMatchObject({
      body: { code: 'suggestion.team_only' },
    });
    expect(board.target).not.toHaveBeenCalled();
    for (const write of [repo.addComment, repo.setState, repo.merge]) {
      expect(write).not.toHaveBeenCalled();
    }
  });

  it('answers as Frapp and tells only its writer', async () => {
    const { service, repo, notifications } = setup();
    repo.audience.mockResolvedValue([
      { chapter_id: 'chapter-a', user_ids: ['writer'] },
    ]);
    await service.answer(team, 'suggestion-1', ' Soon ');
    await settled();
    expect(repo.addComment).toHaveBeenCalledWith(
      expect.objectContaining({ from_team: true, body: 'Soon' }),
    );
    expect(repo.audience).toHaveBeenCalledWith(
      'suggestion-1',
      false,
      'user-team',
    );
    expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
    expect(notifications.notifyMembers).toHaveBeenCalledWith(
      'chapter-a',
      ['writer'],
      {
        title: 'Frapp answered your suggestion',
        body: 'Pin messages in a channel',
        category: 'suggestions',
        priority: 'NORMAL',
        data: {
          target: { screen: 'suggestions', suggestionId: 'suggestion-1' },
        },
      },
    );
  });

  it('built tells its writer and each upvoter, in their own chapter', async () => {
    const { service, repo, notifications } = setup('building');
    repo.audience.mockResolvedValue([
      { chapter_id: 'chapter-a', user_ids: ['ally', 'writer'] },
      { chapter_id: 'chapter-b', user_ids: ['bea'] },
    ]);
    await service.setState(team, 'suggestion-1', 'built');
    await settled();
    expect(
      notifications.notifyMembers.mock.calls.map(([chapter, ids, sent]) => [
        chapter,
        ids,
        (sent as { title: string }).title,
      ]),
    ).toEqual([
      ['chapter-a', ['writer'], 'Frapp built your suggestion'],
      ['chapter-a', ['ally'], 'Frapp built one you upvoted'],
      ['chapter-b', ['bea'], 'Frapp built one you upvoted'],
    ]);
  });

  it.each(['building', 'closed', 'open'] as const)(
    'tells nobody it is %s',
    async (state) => {
      const { service, repo, notifications } = setup('built');
      await service.setState(team, 'suggestion-1', state);
      await settled();
      expect(repo.setState).toHaveBeenCalledWith('suggestion-1', state);
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
    },
  );

  it('says built once: a second tap changes and tells nothing', async () => {
    const { service, repo } = setup('built');
    await service.setState(team, 'suggestion-1', 'built');
    await settled();
    expect(repo.setState).not.toHaveBeenCalled();
    expect(repo.audience).not.toHaveBeenCalled();
  });

  it('keeps the answer when the notice fails', async () => {
    const { service, repo } = setup();
    repo.audience.mockRejectedValue(new Error('down'));
    await expect(service.answer(team, 'suggestion-1', 'Soon')).resolves.toEqual(
      { id: 'suggestion-1' },
    );
    await settled();
  });

  it('merging answers the one that stays, or says why not', async () => {
    const { service, repo, board } = setup();
    await service.merge(team, 'double', 'kept');
    expect(repo.merge).toHaveBeenCalledWith('double', 'kept');
    expect(board.read).toHaveBeenCalledWith(team, 'kept');

    repo.merge.mockResolvedValue(false);
    await expect(service.merge(team, 'double', 'kept')).rejects.toMatchObject({
      body: { code: 'suggestion.merge_refused' },
    });
  });
});
