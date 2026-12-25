import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import {
  MEMBER_ACCESS_HOLDER,
  type ChannelAccessHolder,
} from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMember,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import {
  SPRING_LINE,
  SPRING_TOKEN,
  spring,
} from '#test/helpers/chat-event-names.fixture';
import { BASE_ROLE } from '#test/helpers/inclusions.fixture';
import type { ChatChannel } from '#domain/entities/chat.entity';
import { NotAllowedError, NotFoundError } from '#domain/errors/domain-error';

describe('ChatChannelListService', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockReadReceiptRepo: ChatServiceFixture['mockReadReceiptRepo'];
  let mockPhotoAlbumRepo: ChatServiceFixture['mockPhotoAlbumRepo'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockEventRepo: ChatServiceFixture['mockEventRepo'];
  let chatChannelLists: ChatServiceFixture['chatChannelLists'];
  let chatChannels: ChatServiceFixture['chatChannels'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockReadReceiptRepo,
      mockPhotoAlbumRepo,
      mockMemberRepo,
      mockRbac,
      mockEventRepo,
      chatChannelLists,
      chatChannels,
    } = await createChatServiceFixture());
  });

  const EXEC_TIER = '00000000-0000-4000-8000-0000000071e1';
  const OFFICERS = `tier:${EXEC_TIER}`;
  const holderOf = (...entries: string[]): ChannelAccessHolder => ({
    ...MEMBER_ACCESS_HOLDER,
    entries: new Set(entries),
  });

  // A channel row is not neutral metadata. `name` + `member_ids` +
  // the server's `dm-<a>-<b>` naming means one unfiltered row discloses a DM
  // pair twice over, so these assert on the payload, not on what a UI draws.
  describe('channel reads are access-filtered', () => {
    const dmMine: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm-mine',
      name: 'dm-user-1-user-2',
      type: 'DM',
      member_ids: ['user-1', 'user-2'],
    };
    const dmTheirs: ChatChannel = {
      ...baseChannel,
      id: 'ch-dm-theirs',
      name: 'dm-user-2-user-3',
      type: 'DM',
      member_ids: ['user-2', 'user-3'],
    };
    const privMine: ChatChannel = {
      ...baseChannel,
      id: 'ch-priv-mine',
      name: 'my-committee',
      type: 'PRIVATE',
      member_ids: ['user-1'],
    };
    const privTheirs: ChatChannel = {
      ...baseChannel,
      id: 'ch-priv-theirs',
      name: 'exec-secrets',
      description: 'exec only',
      type: 'PRIVATE',
      member_ids: ['user-2'],
    };
    const roleGated: ChatChannel = {
      ...baseChannel,
      id: 'ch-exec',
      name: 'exec',
      type: 'ROLE_GATED',
      who_can_see: [OFFICERS],
    };
    // The row shape #1008 was about: a PRIVATE channel whose membership is
    // NULL. `privMine`/`privTheirs` both carry explicit lists, so they encode a
    // shape the API could produce only *after* the creator seed — this one
    // covers the orphan. It is unreachable through create now, but #1302's
    // remove-member route can reproduce it by removing the last member, which
    // is the hazard that issue's own criteria call out.
    const privOrphan: ChatChannel = {
      ...baseChannel,
      id: 'ch-priv-orphan',
      name: 'orphaned-committee',
      type: 'PRIVATE',
      member_ids: null,
    };
    const everything = [
      baseChannel,
      dmMine,
      dmTheirs,
      privMine,
      privTheirs,
      privOrphan,
      roleGated,
    ];

    describe('getChannels', () => {
      it('returns PUBLIC channels, the caller’s own DM, and their own PRIVATE channel', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(result.map((channel) => channel.id)).toEqual([
          'ch-chan-1',
          'ch-dm-mine',
          'ch-priv-mine',
        ]);
      });

      // #2303: a hidden DM stays in the response, flagged, so a jump that
      // resolves a channel id against this list still finds it.
      it('flags only the DMs the caller has hidden, and keeps them in the list', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
          new Set(['ch-dm-mine']),
        );

        const result = await chatChannelLists.getChannelList('ch-1', 'user-1');

        expect(result.map((channel) => [channel.id, channel.hidden])).toEqual([
          ['ch-chan-1', false],
          ['ch-dm-mine', true],
          ['ch-priv-mine', false],
        ]);
        expect(mockReadReceiptRepo.findHiddenChannelIds).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('shows every channel rather than failing the list when the hidden lookup fails', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockReadReceiptRepo.findHiddenChannelIds.mockRejectedValue(
          new Error('function get_hidden_channel_ids does not exist'),
        );

        const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

        const result = await chatChannelLists.getChannelList('ch-1', 'user-1');

        expect(result.map((channel) => [channel.id, channel.hidden])).toEqual([
          ['ch-chan-1', false],
          ['ch-dm-mine', false],
          ['ch-priv-mine', false],
        ]);
        expect(reported).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            level: 'warning',
            site: 'chat-hidden-channels-read',
          }),
        );
        reported.mockRestore();
      });

      it('skips the hidden lookup when the caller has no DM in the list', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

        const result = await chatChannelLists.getChannelList('ch-1', 'user-1');

        expect(result.map((channel) => channel.hidden)).toEqual([false]);
        expect(mockReadReceiptRepo.findHiddenChannelIds).not.toHaveBeenCalled();
      });

      it('names the album each channel keeps, and never one of a channel the caller cannot read', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockPhotoAlbumRepo.findChannelAlbumIds.mockResolvedValue([
          { id: 'album-secrets', channel_id: 'ch-priv-theirs' },
          { id: 'album-mine', channel_id: 'ch-priv-mine' },
        ]);

        const result = await chatChannelLists.getChannelList('ch-1', 'user-1');

        expect(
          result.map((channel) => [channel.id, channel.photo_album_id]),
        ).toEqual([
          ['ch-chan-1', null],
          ['ch-dm-mine', null],
          ['ch-priv-mine', 'album-mine'],
        ]);
        expect(JSON.stringify(result)).not.toContain('album-secrets');
        expect(mockPhotoAlbumRepo.findChannelAlbumIds.mock.calls).toEqual([
          ['ch-1'],
        ]);
      });

      it('lists every channel with no word on its album, never "keeps none", when the album lookup fails', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
          new Set(['ch-dm-mine']),
        );
        mockPhotoAlbumRepo.findChannelAlbumIds.mockRejectedValue(
          new Error('down'),
        );

        const reported = jest.spyOn(caughtFailure, 'reportCaughtFailure');

        const result = await chatChannelLists.getChannelList('ch-1', 'user-1');

        // What the list says besides the album is untouched.
        expect(
          result.map((channel) => [
            channel.id,
            channel.hidden,
            'photo_album_id' in channel,
          ]),
        ).toEqual([
          ['ch-chan-1', false, false],
          ['ch-dm-mine', true, false],
          ['ch-priv-mine', false, false],
        ]);
        expect(reported).toHaveBeenCalledTimes(1);
        expect(reported).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({
            level: 'warning',
            site: 'chat-channel-albums-read',
          }),
        );
        reported.mockRestore();
      });

      it('leaves getChannels (the Activity page’s read) without the hidden and album lookups', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(
          result.every(
            (channel) =>
              !('hidden' in channel) && !('photo_album_id' in channel),
          ),
        ).toBe(true);
        expect(mockReadReceiptRepo.findHiddenChannelIds).not.toHaveBeenCalled();
        expect(mockPhotoAlbumRepo.findChannelAlbumIds).not.toHaveBeenCalled();
      });

      it('hides a PRIVATE channel whose member_ids is NULL from everyone', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        for (const userId of ['user-1', 'user-2', 'user-3']) {
          const result = await chatChannelLists.getChannels('ch-1', userId);
          expect(result.map((channel) => channel.id)).not.toContain(
            'ch-priv-orphan',
          );
        }
      });

      it('does not return a DM between two other members', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        // The pair leaks through two independent fields, so assert both: the
        // uuid pair is in `name` as well as in `member_ids`.
        expect(result.map((channel) => channel.id)).not.toContain(
          'ch-dm-theirs',
        );
        expect(result.some((channel) => channel.name.includes('user-3'))).toBe(
          false,
        );
        expect(
          result.some((channel) =>
            (channel.member_ids ?? []).includes('user-3'),
          ),
        ).toBe(false);
      });

      it('does not return another member’s PRIVATE channel', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([
          baseChannel,
          privTheirs,
        ]);

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(result.map((channel) => channel.id)).toEqual(['ch-chan-1']);
        expect(
          result.some((channel) => channel.description === 'exec only'),
        ).toBe(false);
      });

      it('hides a channel whose who-can-see list leaves the caller out', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([roleGated]);

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(result).toEqual([]);
      });

      it('returns it once the caller holds a tier or role on the list', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([roleGated]);
        mockRbac.getChannelAccessHolder.mockResolvedValue(holderOf(OFFICERS));

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(result.map((channel) => channel.id)).toEqual(['ch-exec']);
      });

      it('returns nothing for a caller who is not a chapter member', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue(everything);
        mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);

        const result = await chatChannelLists.getChannels('ch-1', 'ghost');

        expect(result).toEqual([]);
      });

      it('returns an empty list without a membership lookup when the chapter has no channels', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([]);

        const result = await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(result).toEqual([]);
        expect(mockMemberRepo.findByUserAndChapter).not.toHaveBeenCalled();
      });

      // The read filter and the post flag each ask once for the whole list
      // (#5643: `members:view` decides every channel), with the same role
      // ids, so the roles are one read per request (`readRolesByIds`).
      it('resolves what the caller holds once per pass, never per channel', async () => {
        mockChannelRepo.findByChapter.mockResolvedValue([baseChannel, dmMine]);

        await chatChannelLists.getChannels('ch-1', 'user-1');

        const calls = mockRbac.getChannelAccessHolder.mock.calls as [
          string,
          { role_ids?: string[] | null },
          boolean,
        ][];
        expect(calls).toHaveLength(2);
        expect(calls[0][1].role_ids).toEqual(calls[1][1].role_ids);
      });

      it('reads the chapter’s channels exactly once', async () => {
        // Pins the array-taking filter. Routing this list back through
        // `filterAccessibleChannelIds` would re-read every channel in the
        // chapter on a request that already holds the rows.
        mockChannelRepo.findByChapter.mockResolvedValue(everything);

        await chatChannelLists.getChannels('ch-1', 'user-1');

        expect(mockChannelRepo.findByChapter).toHaveBeenCalledTimes(1);
      });
    });

    describe('getChannel', () => {
      it('returns a channel the caller can read, annotated with can_post (#704)', async () => {
        mockChannelRepo.findById.mockResolvedValue(baseChannel);

        await expect(
          chatChannelLists.getChannel('ch-chan-1', 'ch-1', 'user-1'),
        ).resolves.toEqual({ ...baseChannel, can_post: true });
      });

      it('rejects a PRIVATE channel the caller is not in', async () => {
        mockChannelRepo.findById.mockResolvedValue(privTheirs);

        await expect(
          chatChannelLists.getChannel('ch-priv-theirs', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotAllowedError);
      });

      it('404s a channel that does not resolve within the chapter', async () => {
        mockChannelRepo.findById.mockResolvedValue(null);

        await expect(
          chatChannelLists.getChannel('ch-nope', 'ch-1', 'user-1'),
        ).rejects.toThrow(NotFoundError);
      });

      it('still resolves the channel for updateChannel without a per-user check', async () => {
        // `channels:manage` authorizes the mutation; membership of the channel
        // does not. An officer editing a PRIVATE channel they are not in must
        // keep working even though they can no longer GET it.
        mockChannelRepo.findById.mockResolvedValue(privTheirs);
        mockChannelRepo.update.mockResolvedValue(privTheirs);

        await expect(
          chatChannels.updateChannel('ch-priv-theirs', 'ch-1', {
            name: 'renamed',
          }),
        ).resolves.toEqual(privTheirs);
        expect(mockChannelRepo.update).toHaveBeenCalled();
      });

      it('still resolves the channel for deleteChannel without a per-user check', async () => {
        mockChannelRepo.findById.mockResolvedValue(privTheirs);
        mockChannelRepo.delete.mockResolvedValue(undefined);

        await expect(
          chatChannels.deleteChannel('ch-priv-theirs', 'ch-1'),
        ).resolves.toBeUndefined();
        expect(mockChannelRepo.delete).toHaveBeenCalled();
      });
    });
  });

  describe('getLatestMessages', () => {
    const latest = (channelId: string) => ({
      channel_id: channelId,
      message_id: `m-${channelId}`,
      sender_id: 'user-2',
      author_name: null,
      content: 'see you at 6',
      kind: 'text',
      payload: null,
      attachment_count: 0,
      created_at: '2026-11-06T18:00:00Z',
      forwarded_from: null,
      has_gif: false,
      read_status: null,
    });

    it('drops channels the caller cannot read, and DMs they hid', async () => {
      // A preview says far more than a count about a conversation between two
      // other members, so this filter carries the same weight as the unread one.
      const theirs: ChatChannel = {
        ...baseChannel,
        id: 'private-not-mine',
        type: 'PRIVATE',
        member_ids: ['someone-else', 'another'],
      };
      const hiddenDm: ChatChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findByIds.mockResolvedValue([
        baseChannel,
        theirs,
        hiddenDm,
      ]);
      mockMessageRepo.findLatestPerChannel.mockResolvedValue([
        latest(baseChannel.id),
        latest(theirs.id),
        latest(hiddenDm.id),
      ]);
      mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
        new Set([hiddenDm.id]),
      );

      await expect(
        chatChannelLists.getLatestMessages('ch-1', 'user-1'),
      ).resolves.toEqual([latest(baseChannel.id)]);
      expect(mockMessageRepo.findLatestPerChannel).toHaveBeenCalledWith(
        'ch-1',
        'user-1',
      );
    });

    describe('a message that mentions an event (#8816)', () => {
      const second: ChatChannel = { ...baseChannel, id: 'ch-second' };
      const mentioning = () => [
        { ...latest(baseChannel.id), content: SPRING_TOKEN },
        {
          ...latest(second.id),
          content: '',
          forwarded_from: {
            message_id: 'm-orig',
            channel_id: baseChannel.id,
            sender_id: 'user-2',
            created_at: '2026-11-06T17:00:00Z',
            author_name: null,
            content: `rides to ${SPRING_TOKEN}`,
            gif: null,
            attachment_count: 0,
            deleted: false,
            sender_blocked: false,
          },
        },
      ];
      const read = async (role: string) => {
        mockMemberRepo.findByUserAndChapter.mockResolvedValue({
          ...baseMember,
          role_ids: [role],
        });
        const rows = await chatChannelLists.getLatestMessages('ch-1', 'user-1');
        return [rows[0].content, rows[1].forwarded_from?.content];
      };

      beforeEach(() => {
        mockChannelRepo.findByIds.mockResolvedValue([baseChannel, second]);
        mockMessageRepo.findLatestPerChannel.mockResolvedValue(mentioning());
        mockEventRepo.findByIds.mockResolvedValue([spring()]);
      });

      it('names it to a member it invites, in one read for every channel', async () => {
        await expect(read(BASE_ROLE.actives)).resolves.toEqual([
          SPRING_LINE,
          'rides to Spring formal',
        ]);
        expect(mockEventRepo.findByIds).toHaveBeenCalledTimes(1);
      });

      it('says "an event" to a member it leaves out', async () => {
        await expect(read(BASE_ROLE.alumni)).resolves.toEqual([
          'an event',
          'rides to an event',
        ]);
      });

      it('says "an event", and still answers the list, when the events can’t be read', async () => {
        mockEventRepo.findByIds.mockRejectedValue(new Error('down'));
        await expect(read(BASE_ROLE.actives)).resolves.toEqual([
          'an event',
          'rides to an event',
        ]);
      });
    });

    it('answers an empty list without an access lookup when no channel has a message', async () => {
      mockMessageRepo.findLatestPerChannel.mockResolvedValue([]);

      await expect(
        chatChannelLists.getLatestMessages('ch-1', 'user-1'),
      ).resolves.toEqual([]);
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
    });
  });

  describe('getUnreadCounts', () => {
    const PRIVATE_OTHERS: ChatChannel = {
      ...baseChannel,
      id: 'private-not-mine',
      name: 'their-dm',
      type: 'PRIVATE',
      member_ids: ['someone-else', 'another'],
    };

    it('drops channels the caller cannot read', async () => {
      // The RPC answers for every channel in the chapter on purpose, so this
      // filter is the only thing standing between a member and the knowledge
      // that two other members have an active private conversation. An unread
      // count alone is enough to leak that.
      mockChannelRepo.findByIds.mockResolvedValue([
        baseChannel,
        PRIVATE_OTHERS,
      ]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 3,
          mention_count: 1,
          last_read_at: null,
          first_unread_at: null,
        },
        {
          channel_id: PRIVATE_OTHERS.id,
          unread_count: 9,
          mention_count: 4,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);

      const result = await chatChannelLists.getUnreadCounts('ch-1', 'user-1');

      expect(result).toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 3,
          mention_count: 1,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    // #2303: a hidden DM has no row on screen, so its count would light the
    // app badge with nothing to clear it from — the blocked-sender case above
    // all, since a blocked member's post never brings the thread back.
    it('drops a DM the caller has hidden', async () => {
      const dm: ChatChannel = {
        ...baseChannel,
        id: 'ch-dm',
        type: 'DM',
        member_ids: ['user-1', 'user-2'],
      };
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel, dm]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 1,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
        {
          channel_id: dm.id,
          unread_count: 3,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
      mockReadReceiptRepo.findHiddenChannelIds.mockResolvedValue(
        new Set([dm.id]),
      );

      await expect(
        chatChannelLists.getUnreadCounts('ch-1', 'user-1'),
      ).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 1,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    it('keeps every count when the hidden lookup fails', async () => {
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 2,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
      mockReadReceiptRepo.findHiddenChannelIds.mockRejectedValue(
        new Error('down'),
      );

      await expect(
        chatChannelLists.getUnreadCounts('ch-1', 'user-1'),
      ).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 2,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    it('keeps a readable channel with nothing unread rather than dropping it', async () => {
      // The list needs a row per channel to render; a zero is a real answer.
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 0,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);

      await expect(
        chatChannelLists.getUnreadCounts('ch-1', 'user-1'),
      ).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          unread_count: 0,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);
    });

    it('does not consult the access filter when the RPC returns nothing', async () => {
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([]);

      await expect(
        chatChannelLists.getUnreadCounts('ch-1', 'user-1'),
      ).resolves.toEqual([]);
      expect(mockChannelRepo.findByIds).not.toHaveBeenCalled();
      expect(mockChannelRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('returns nothing for a non-member rather than the whole chapter', async () => {
      mockMemberRepo.findByUserAndChapter.mockResolvedValue(null);
      mockChannelRepo.findByIds.mockResolvedValue([baseChannel]);
      mockReadReceiptRepo.getUnreadCounts.mockResolvedValue([
        {
          channel_id: baseChannel.id,
          unread_count: 5,
          mention_count: 0,
          last_read_at: null,
          first_unread_at: null,
        },
      ]);

      await expect(
        chatChannelLists.getUnreadCounts('ch-1', 'ghost'),
      ).resolves.toEqual([]);
    });
  });
});
