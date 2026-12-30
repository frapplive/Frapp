import { SYSTEM_SENDER_ID } from '#domain/constants/chat';
import { InvalidInputError, NotFoundError } from '#domain/errors/domain-error';
import type { IChatMemberBlockRepository } from '#domain/repositories/chat-moderation.repository.interface';
import type { ISharedConversationRepository } from '#domain/repositories/shared-conversation.repository.interface';
import type { ChannelAccessService } from './channel-access.service';
import { PersonBlockService } from './person-block.service';
import type { ProfilePhotoUrlService } from './profile-photo-url.service';

const HOME = 'chapter-1';
const ME = 'user-me';
const THEM = 'user-them';
const CHANNEL = 'channel-1';

const blocked = {
  user_id: THEM,
  name: 'Jordan Ellis',
  avatar_url: null,
  chapter_name: 'Alpha Beta',
  created_at: '2026-12-20T00:00:00.000Z',
};

function setup(channel: object = { id: CHANNEL, seat: {} }) {
  const repo = {
    listPeopleBlocked: jest.fn().mockResolvedValue([blocked]),
    blockPerson: jest.fn().mockResolvedValue(undefined),
    unblockPerson: jest.fn().mockResolvedValue(undefined),
  };
  const shared = {
    findPeople: jest.fn().mockResolvedValue({
      people: [{ user_id: THEM, chapter_id: 'chapter-2', here: false }],
      chapters: [],
    }),
  };
  const access = { assertChannelAccess: jest.fn().mockResolvedValue(channel) };
  const photos = {
    signRows: jest.fn((rows: { user_id: string }[], ownerOf) =>
      Promise.resolve(
        rows.map((row) => ({ ...row, avatar_url: `signed:${ownerOf(row)}` })),
      ),
    ),
  };
  const service = new PersonBlockService(
    repo as unknown as IChatMemberBlockRepository,
    shared as unknown as ISharedConversationRepository,
    access as unknown as ChannelAccessService,
    photos as unknown as ProfilePhotoUrlService,
  );
  const block = (userId = THEM) =>
    service.block(HOME, ME, { userId, channelId: CHANNEL });
  return { service, block, repo, shared, access };
}

describe('PersonBlockService', () => {
  it('blocks someone in the conversation, for the chapter they speak for', async () => {
    const { block, repo, access } = setup();
    await expect(block()).resolves.toEqual({
      ...blocked,
      avatar_url: `signed:${THEM}`,
    });
    expect(access.assertChannelAccess).toHaveBeenCalledWith(
      CHANNEL,
      HOME,
      ME,
      'read',
      { between: true },
    );
    expect(repo.blockPerson).toHaveBeenCalledWith(ME, THEM, 'chapter-2');
  });

  it('answers the same for everyone a group shows, whether or not they read it', async () => {
    const { service, repo, shared } = setup({
      id: CHANNEL,
      type: 'SHARED_GROUP',
      seat: {},
    });
    const people = ['reads-it', 'never-does'].map((user_id) => ({
      user_id,
      chapter_id: 'chapter-2',
      here: true,
    }));
    shared.findPeople.mockResolvedValue({ people, chapters: [] });
    const answers = [];
    for (const { user_id } of people) {
      repo.listPeopleBlocked.mockResolvedValue([{ ...blocked, user_id }]);
      const answer = await service.block(HOME, ME, {
        userId: user_id,
        channelId: CHANNEL,
      });
      answers.push(JSON.stringify(answer).replaceAll(user_id, 'them'));
    }
    expect(answers[1]).toBe(answers[0]);
    expect(repo.blockPerson).toHaveBeenCalledTimes(2);
  });

  it("answers 404 for anyone who isn't in it, and in a chapter's own channel", async () => {
    const outside = setup();
    await expect(outside.block('user-else')).rejects.toThrow(NotFoundError);
    expect(outside.repo.blockPerson).not.toHaveBeenCalled();

    const own = setup({ id: CHANNEL });
    await expect(own.block()).rejects.toThrow(NotFoundError);
    expect(own.shared.findPeople).not.toHaveBeenCalled();
    expect(own.repo.blockPerson).not.toHaveBeenCalled();
  });

  it('blocks nothing in a conversation the caller has no place in', async () => {
    const { block, access, repo } = setup();
    access.assertChannelAccess.mockRejectedValue(
      new NotFoundError('Channel not found'),
    );
    await expect(block()).rejects.toThrow(NotFoundError);
    expect(repo.blockPerson).not.toHaveBeenCalled();
  });

  it.each([ME, SYSTEM_SENDER_ID])('refuses %s', async (userId) => {
    const { block, repo } = setup();
    await expect(block(userId)).rejects.toThrow(InvalidInputError);
    expect(repo.blockPerson).not.toHaveBeenCalled();
  });
});
