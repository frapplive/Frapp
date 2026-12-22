import { FIRST_WEEK_MESSAGE } from '@repo/validation';
import type { IRushBidRepository } from '#domain/repositories/rush-bid.repository.interface';
import type { IPledgeClassRepository } from '#domain/repositories/pledge-class.repository.interface';
import type { IChapterGroupRepository } from '#domain/repositories/chapter-group.repository.interface';
import type { IRoleRepository } from '#domain/repositories/role.repository.interface';
import type { IChatMessageRepository } from '#domain/repositories/chat.repository.interface';
import { CHAPTER, MEMBER, row } from '#test/helpers/fake-rush-bids';
import { BidWelcomeService } from './bid-welcome.service';
import type { ChatChannelService } from './chat-channel.service';
import type { ChatSendService } from './chat-send.service';
import type { RbacService } from './rbac.service';
import type { RushSettingsService } from './rush-settings.service';

const CHAIR = 'chair-1';
const NOW = new Date('2026-11-26T15:00:00Z');

describe('BidWelcomeService (#6561)', () => {
  let classChannel: string | null;
  let pledgeClassRepo: {
    findById: jest.Mock;
    findChannelId: jest.Mock;
    setChannelIfUnset: jest.Mock;
  };
  let chat: {
    createChannel: jest.Mock;
    sendMessage: jest.Mock;
    deleteChannel: jest.Mock;
  };
  let messages: { update: jest.Mock };
  let settings: { postableCardChannel: jest.Mock };
  let bidRepo: { countClassBids: jest.Mock };
  let service: BidWelcomeService;

  beforeEach(() => {
    classChannel = null;
    pledgeClassRepo = {
      findById: jest
        .fn()
        .mockResolvedValue({ id: 'class-spring', name: 'Spring 2027' }),
      findChannelId: jest.fn(() => Promise.resolve(classChannel)),
      setChannelIfUnset: jest.fn((_id: string, _ch: string, id: string) => {
        if (classChannel) return Promise.resolve(false);
        classChannel = id;
        return Promise.resolve(true);
      }),
    };
    chat = {
      createChannel: jest.fn().mockResolvedValue({ id: 'chan-new' }),
      sendMessage: jest
        .fn()
        .mockResolvedValue({ message: { id: 'msg-1' }, deduplicated: false }),
      deleteChannel: jest.fn().mockResolvedValue(undefined),
    };
    messages = { update: jest.fn().mockResolvedValue({}) };
    settings = {
      postableCardChannel: jest.fn().mockResolvedValue({
        channel: { id: 'chan-rush' },
        readerIds: [CHAIR, MEMBER],
      }),
    };
    bidRepo = {
      countClassBids: jest
        .fn()
        .mockResolvedValue({ yes: 4, out: 8, expired: 1 }),
    };
    const groups = {
      findByChapter: jest.fn().mockResolvedValue([
        { id: 'group-major', kind: 'major', pledge_class_id: null },
        {
          id: 'group-spring',
          kind: 'pledge_class',
          pledge_class_id: 'class-spring',
        },
      ]),
    };
    const roles = {
      findByChapter: jest.fn().mockResolvedValue([
        { id: 'role-pres', chapter_id: CHAPTER, permissions: ['*'] },
        {
          id: 'role-rush',
          chapter_id: CHAPTER,
          permissions: ['members:view', 'rush:manage'],
        },
        { id: 'role-brother', chapter_id: CHAPTER, permissions: ['rush:bid'] },
      ]),
    };
    const rbac = {
      getChapterMemberAccess: jest.fn().mockResolvedValue([
        { user_id: 'pres', permissions: new Set(['*']) },
        { user_id: CHAIR, permissions: new Set(['rush:manage']) },
        { user_id: MEMBER, permissions: new Set(['rush:bid']) },
      ]),
    };
    service = new BidWelcomeService(
      bidRepo as unknown as IRushBidRepository,
      pledgeClassRepo as unknown as IPledgeClassRepository,
      groups as unknown as IChapterGroupRepository,
      roles as unknown as IRoleRepository,
      messages as unknown as IChatMessageRepository,
      chat as unknown as ChatChannelService,
      chat as unknown as ChatSendService,
      rbac as unknown as RbacService,
      settings as unknown as RushSettingsService,
    );
  });

  describe('the class channel', () => {
    it('reads its id for the yes, and answers null with no class or a failed read', async () => {
      classChannel = 'chan-spring';
      await expect(
        service.classChannelId(CHAPTER, 'class-spring'),
      ).resolves.toBe('chan-spring');
      await expect(service.classChannelId(CHAPTER, null)).resolves.toBeNull();
      pledgeClassRepo.findChannelId.mockRejectedValueOnce(new Error('down'));
      await expect(
        service.classChannelId(CHAPTER, 'class-spring'),
      ).resolves.toBeNull();
    });

    it('opens it to the class and whoever manages recruitment, pins Your first week, and stores it', async () => {
      await expect(
        service.ensureClassChannel(CHAPTER, 'class-spring', [MEMBER]),
      ).resolves.toBe('chan-new');
      expect(chat.createChannel).toHaveBeenCalledWith(
        {
          chapter_id: CHAPTER,
          name: 'spring-2027',
          description: 'Spring 2027 class',
          type: 'ROLE_GATED',
          // The President's `*` passes every list; a plain brother is out.
          who_can_see: ['group:group-spring', 'role:role-rush'],
          who_can_post: null,
        },
        // The extender doesn't manage recruitment, so the chair posts.
        CHAIR,
      );
      expect(chat.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          channel_id: 'chan-new',
          sender_id: CHAIR,
          content: FIRST_WEEK_MESSAGE,
          system_originated: true,
        }),
      );
      expect(messages.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ is_pinned: true, pinned_by: CHAIR }),
      );
      expect(classChannel).toBe('chan-new');
    });

    it('makes nothing when the class already has one', async () => {
      classChannel = 'chan-old';
      await expect(
        service.ensureClassChannel(CHAPTER, 'class-spring', [CHAIR]),
      ).resolves.toBe('chan-old');
      expect(chat.createChannel).not.toHaveBeenCalled();
    });

    it('keeps the other first join’s channel and deletes its own spare', async () => {
      pledgeClassRepo.setChannelIfUnset.mockImplementation(() => {
        classChannel = 'chan-theirs';
        return Promise.resolve(false);
      });
      await expect(
        service.ensureClassChannel(CHAPTER, 'class-spring', [CHAIR]),
      ).resolves.toBe('chan-theirs');
      expect(chat.deleteChannel).toHaveBeenCalledWith('chan-new', CHAPTER);
      expect(chat.sendMessage).not.toHaveBeenCalled();
    });

    it('answers null, never throws, when re-reading the other join’s channel fails', async () => {
      pledgeClassRepo.setChannelIfUnset.mockResolvedValue(false);
      pledgeClassRepo.findChannelId
        .mockResolvedValueOnce(null)
        .mockRejectedValueOnce(new Error('down'));
      await expect(
        service.ensureClassChannel(CHAPTER, 'class-spring', [CHAIR]),
      ).resolves.toBeNull();
    });

    it('never throws: a failure costs the channel, not the join', async () => {
      chat.createChannel.mockRejectedValue(new Error('down'));
      await expect(
        service.ensureClassChannel(CHAPTER, 'class-spring', [CHAIR]),
      ).resolves.toBeNull();
      await expect(
        service.ensureClassChannel(CHAPTER, null, [CHAIR]),
      ).resolves.toBeNull();
    });
  });

  describe('the # Rush card', () => {
    const accepted = () =>
      row({
        id: 'cand-9',
        display_name: 'Leo Park',
        bid_state: 'accepted',
        bid_extended_by: MEMBER,
        pledge_class_id: 'class-spring',
      });

    it('posts the yes as plain words and a payload, as a reader of the channel', async () => {
      classChannel = 'chan-spring';
      await service.postAcceptedCard(accepted(), CHAPTER, NOW);
      expect(chat.sendMessage).toHaveBeenCalledWith({
        chapter_id: CHAPTER,
        channel_id: 'chan-rush',
        sender_id: MEMBER,
        content: 'Leo Park said yes · Spring 2027 · 4 of 12',
        kind: 'bid_accepted',
        payload: {
          candidate_id: 'cand-9',
          display_name: 'Leo Park',
          class_id: 'class-spring',
          class_name: 'Spring 2027',
          class_yes: 4,
          class_size: 12,
          class_channel_id: 'chan-spring',
        },
        client_message_id: 'bid-accepted:cand-9',
        system_originated: true,
      });
    });

    it('posts every try with one key and one sender, so chat keeps one card', async () => {
      // Nobody on the bid reads the channel: the fallback reader must not
      // depend on the order the readers came back in.
      const nobody = row({
        id: 'cand-9',
        display_name: 'Leo Park',
        bid_state: 'accepted',
        bid_extended_by: 'someone-else',
      });
      settings.postableCardChannel
        .mockResolvedValueOnce({
          channel: { id: 'chan-rush' },
          readerIds: [MEMBER, CHAIR],
        })
        .mockResolvedValueOnce({
          channel: { id: 'chan-rush' },
          readerIds: [CHAIR, MEMBER],
        });
      await service.postAcceptedCard(nobody, CHAPTER, NOW);
      await service.postAcceptedCard(nobody, CHAPTER, NOW);
      const [first, second] = chat.sendMessage.mock.calls.map(
        ([input]) => input as { sender_id: string; client_message_id: string },
      );
      expect(first?.client_message_id).toBe('bid-accepted:cand-9');
      expect(second?.client_message_id).toBe(first?.client_message_id);
      expect(second?.sender_id).toBe(first?.sender_id);
    });

    it('posts nothing once the channel no longer passes the rush:view rule', async () => {
      settings.postableCardChannel.mockResolvedValue(null);
      await service.postAcceptedCard(accepted(), CHAPTER, NOW);
      expect(chat.sendMessage).not.toHaveBeenCalled();
    });

    it('never throws', async () => {
      chat.sendMessage.mockRejectedValue(new Error('down'));
      await expect(
        service.postAcceptedCard(accepted(), CHAPTER, NOW),
      ).resolves.toBeUndefined();
    });
  });
});
