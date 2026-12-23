import { MEMBER_ACCESS_HOLDER } from '#domain/utils/channel-access';
import {
  baseChannel,
  baseMessage,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';
import type { ChatChannel, ChatMessage } from '#domain/entities/chat.entity';
import { SYSTEM_SENDER_ID } from '#domain/constants/chat';

describe('Mentions in a sent or edited message', () => {
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockMessageRepo: ChatServiceFixture['mockMessageRepo'];
  let mockMemberRepo: ChatServiceFixture['mockMemberRepo'];
  let mockRbac: ChatServiceFixture['mockRbac'];
  let mockChatBlocks: ChatServiceFixture['mockChatBlocks'];
  let chatSends: ChatServiceFixture['chatSends'];
  let chatEdits: ChatServiceFixture['chatEdits'];

  beforeEach(async () => {
    ({
      mockChannelRepo,
      mockMessageRepo,
      mockMemberRepo,
      mockRbac,
      mockChatBlocks,
      chatSends,
      chatEdits,
    } = await createChatServiceFixture());
  });

  describe('sendMessage — mention resolution', () => {
    const roster = [
      { user_id: 'user-1', display_name: 'Sender One', role_ids: ['r-member'] },
      {
        user_id: 'user-2',
        display_name: 'Jane Doe',
        role_ids: ['r-member', 'r-officers'],
      },
      { user_id: 'user-3', display_name: 'Janet Roe', role_ids: ['r-member'] },
    ];

    function seedRoster() {
      mockMemberRepo.findChapterMemberIdentities.mockResolvedValue(roster);
    }

    /** Who `RbacService` says is in the chapter, each holding `members:view`. */
    function seedAccess(userIds: readonly string[]) {
      mockRbac.getChapterMemberAccess.mockResolvedValue(
        userIds.map((user_id) => ({
          user_id,
          channel_access: MEMBER_ACCESS_HOLDER,
          top_role_rank: null,
          top_tier: null,
          top_role: null,
        })),
      );
    }

    // Everyone on the roster reads the public channel these send in; the
    // #6783 cases below narrow it.
    beforeEach(() => seedAccess(roster.map((member) => member.user_id)));

    describe("a mention of a member who can't read the channel (#6783)", () => {
      // Jane (user-2) is the only Officer, and isn't in this private channel.
      const privateChannel: ChatChannel = {
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['user-1', 'user-3'],
      };

      beforeEach(() => {
        seedRoster();
        mockChannelRepo.findById.mockResolvedValue(privateChannel);
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Officers'),
        ]);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      async function send(content: string) {
        await chatSends.sendMessage({
          channel_id: privateChannel.id,
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content,
        });
        return mockMessageRepo.create.mock.calls.at(-1)?.[0];
      }

      it('is not stored, so the name stays plain text', async () => {
        const row = await send('hey @janedoe and @Janet');
        expect(row?.mentions).toEqual(['user-3']);
        expect(row?.content).toBe('hey @janedoe and @Janet');
      });

      it("reaches only a role's holders who can read it", async () => {
        expect((await send('@Officers meeting'))?.mentions).toEqual([]);
      });

      it('still resolves the name chapter-wide, so @Jan stays ambiguous', async () => {
        // Jane can't read it, but `@jan` must not fall to Janet for that.
        expect((await send('@jan hi'))?.mentions).toEqual([]);
      });

      it('keeps the chapter-wide mentions when the readers read fails', async () => {
        mockRbac.getChapterMemberAccess.mockRejectedValue(new Error('db down'));
        expect((await send('hey @janedoe'))?.mentions).toEqual(['user-2']);
      });

      it('is narrowed on an edit too', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          channel_id: privateChannel.id,
          sender_id: 'user-1',
          mentions: [],
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@janedoe @Janet',
        );
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ mentions: ['user-3'] }),
        );
      });
    });

    const role = (
      id: string,
      name: string,
      extra: Partial<{
        system_key: string | null;
        display_order: number;
        mentionable: boolean;
      }> = {},
    ) => ({
      id,
      chapter_id: 'ch-1',
      name,
      system_key: null,
      permissions: [],
      is_system: false,
      display_order: 1,
      color: null,
      mentionable: true,
      created_at: '2026-11-06T00:00:00Z',
      ...extra,
    });

    describe('role mentions (2026-11-06)', () => {
      beforeEach(() => {
        seedRoster();
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Officers'),
          // The Everyone role (#4191): pinged as @everyone, off by default.
          role('r-member', 'Everyone', {
            system_key: 'EVERYONE',
            display_order: 9,
            mentionable: false,
          }),
        ]);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      async function send(content: string, senderId = 'user-1') {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: senderId,
          content,
        });
        return mockMessageRepo.create.mock.calls.at(-1)?.[0]?.mentions;
      }

      it('expands a role to everyone holding it', async () => {
        await expect(send('@Officers meeting at 8')).resolves.toEqual([
          'user-2',
        ]);
        // A role whose switch is on never needs the sender's permissions.
        expect(mockRbac.getEffectivePermissions).not.toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('lets a member ping nobody through a role an officer switched off', async () => {
        mockRbac.getEffectivePermissions.mockResolvedValue(['members:view']);
        await expect(send('@everyone read this')).resolves.toEqual([]);
        expect(mockRbac.getEffectivePermissions).toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('lets an officer ping a role that is switched off', async () => {
        mockRbac.getEffectivePermissions.mockResolvedValue(['channels:manage']);
        await expect(send('@everyone read this')).resolves.toEqual([
          'user-1',
          'user-2',
          'user-3',
        ]);
      });

      it('lets anyone ping a role whose switch is on, however big', async () => {
        // On by default (owner, 2026-11-06): a role everyone holds included.
        mockRbac.findByChapter.mockResolvedValue([
          role('r-member', 'Brothers'),
        ]);
        await expect(send('@Brothers hi')).resolves.toEqual([
          'user-1',
          'user-2',
          'user-3',
        ]);
        expect(mockRbac.getEffectivePermissions).not.toHaveBeenCalledWith(
          'ch-1',
          'user-1',
        );
      });

      it('re-resolves a role mention on edit as the editor', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'cc @Officers');
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({ mentions: ['user-2'] }),
        );
      });
    });

    describe('role picks (#7612)', () => {
      beforeEach(() => {
        seedRoster();
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Officers'),
          role('r-member', 'Everyone', {
            system_key: 'EVERYONE',
            display_order: 9,
            mentionable: false,
          }),
        ]);
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      const officersPick = {
        kind: 'role',
        id: 'r-officers',
        label: 'Officers',
      };

      it('stores the role a typed name reached, by id, beside the mentions', async () => {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@Officers meeting at 8',
        });
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({
            mentions: ['user-2'],
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it("drops a client's metadata copy and stores only what the server reached", async () => {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hi @Jane Doe',
          metadata: {
            role_picks: [{ kind: 'role', id: 'r-member', label: 'Jane Doe' }],
          },
        });
        const stored = mockMessageRepo.create.mock.calls.at(-1)?.[0];
        expect(stored?.metadata).not.toHaveProperty('role_picks');
        expect(stored?.mentions).toEqual(['user-2']);
      });

      it('stores no pick for a role the sender may not ping', async () => {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@everyone hi',
        });
        const stored = mockMessageRepo.create.mock.calls.at(-1)?.[0];
        expect(stored?.mentions).toEqual([]);
        expect(stored?.metadata).not.toHaveProperty('role_picks');
      });

      it('gives an old message picks on an edit only for the roles its new body names', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: 'meeting at 8',
          mentions: [],
          metadata: {},
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);

        await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'meeting at 9');
        expect(
          mockMessageRepo.update.mock.calls.at(-1)?.[1],
        ).not.toHaveProperty('metadata');

        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Officers meeting at 9',
        );
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: ['user-2'],
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it('keeps the stored pick through an edit after the role was renamed', async () => {
        mockRbac.findByChapter.mockResolvedValue([
          role('r-officers', 'Executive Board'),
        ]);
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: '@Officers meeting',
          mentions: ['user-2'],
          metadata: { role_picks: [officersPick] },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Officers meeting at 9',
        );
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it('keeps the stored pick through an edit whose roles read fails', async () => {
        mockRbac.findByChapter.mockRejectedValue(new Error('roles down'));
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: '@Officers meeting',
          mentions: ['user-2'],
          metadata: { role_picks: [officersPick] },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Officers meeting at 9',
        );
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({
            metadata: { role_picks: [officersPick] },
          }),
        );
      });

      it('drops the stored picks when an edit takes the role out, keeping other metadata', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          sender_id: 'user-1',
          content: '@Officers meeting',
          mentions: ['user-2'],
          metadata: { role_picks: [officersPick], other: 1 },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'meeting');
        expect(mockMessageRepo.update).toHaveBeenLastCalledWith(
          'msg-1',
          expect.objectContaining({ mentions: [], metadata: { other: 1 } }),
        );
      });
    });

    it('resolves a mention server-side and stores users.id', async () => {
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'hey @janedoe can you cover?',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: ['user-2'] }),
      );
    });

    it('stores no mention when the token is ambiguous', async () => {
      // "jan" prefixes both Jane and Janet. Guessing would notify the wrong
      // member, and mentions override a per-channel mute — so it fails closed.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: '@jan you around?',
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    describe('picked mentions (#3835)', () => {
      // "Jane Smith" left after the sender's picker loaded the roster; the
      // only Jane left is Jane Doe (user-2).
      const departed = { user_id: 'user-9', label: 'Jane Smith' };

      beforeEach(() => {
        seedRoster();
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('reads a picked member who left as nobody, not as the Jane still here', async () => {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@Jane Smith can you cover?',
        });
        // An old client, with no pick: the first word reaches Jane Doe.
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({ mentions: ['user-2'] }),
        );

        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: '@Jane Smith can you cover?',
          mention_picks: [departed],
        });
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({
            mentions: [],
            metadata: expect.objectContaining({ mention_picks: [departed] }),
          }),
        );
      });

      it('stores only the picks the body writes, never a client metadata copy', async () => {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hi @Jane Doe',
          metadata: {
            mention_picks: [{ user_id: 'user-3', label: 'Jane Doe' }],
          },
          mention_picks: [
            { user_id: 'user-2', label: 'Jane Doe' },
            { user_id: 'user-3', label: 'Janet Roe' },
          ],
        });
        expect(mockMessageRepo.create).toHaveBeenLastCalledWith(
          expect.objectContaining({
            mentions: ['user-2'],
            metadata: {
              mention_picks: [{ user_id: 'user-2', label: 'Jane Doe' }],
            },
          }),
        );
      });

      it('keeps the stored picks through an edit from a client that sends none', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          content: '@Jane Smith can you cover?',
          mentions: [],
          metadata: { mention_picks: [departed] },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);

        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Jane Smith can you cover Friday?',
        );
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: [],
            metadata: { mention_picks: [departed] },
          }),
        );

        // Edited out, the pick goes with it; a pick made in the edit lands.
        mockMessageRepo.update.mockClear();
        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          'ask @Janet Roe',
          [{ user_id: 'user-3', label: 'Janet Roe' }],
        );
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: ['user-3'],
            metadata: {
              mention_picks: [{ user_id: 'user-3', label: 'Janet Roe' }],
            },
          }),
        );
      });

      it('drops a client metadata copy of the picks even when it sends none of its own', async () => {
        await chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hi @Jane Doe',
          metadata: {
            mention_picks: [{ user_id: 'user-3', label: 'Jane Doe' }],
          },
        });
        const stored = mockMessageRepo.create.mock.calls.at(-1)?.[0];
        expect(stored?.metadata).not.toHaveProperty('mention_picks');
        expect(stored?.mentions).toEqual(['user-2']);
      });

      it('lets an edit re-pick a label, replacing the stored pick for it', async () => {
        mockMessageRepo.findById.mockResolvedValue({
          ...baseMessage,
          content: '@Jane Doe hi',
          mentions: ['user-2'],
          metadata: {
            mention_picks: [{ user_id: 'user-2', label: 'Jane Doe' }],
          },
        });
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        // Someone else now holds the name; the sender picked them instead.
        mockMemberRepo.findChapterMemberIdentities.mockResolvedValue([
          ...roster,
          { user_id: 'user-4', display_name: 'Jane Doe', role_ids: [] },
        ]);
        seedAccess(['user-1', 'user-2', 'user-3', 'user-4']);

        await chatEdits.editMessage(
          'msg-1',
          'ch-1',
          'user-1',
          '@Jane Doe hi!',
          [{ user_id: 'user-4', label: 'Jane Doe' }],
        );
        expect(mockMessageRepo.update).toHaveBeenCalledWith(
          'msg-1',
          expect.objectContaining({
            mentions: ['user-4'],
            metadata: {
              mention_picks: [{ user_id: 'user-4', label: 'Jane Doe' }],
            },
          }),
        );
      });

      it('leaves metadata alone on an edit with no picks either side', async () => {
        mockMessageRepo.findById.mockResolvedValue(baseMessage);
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'plain edit');
        expect(
          mockMessageRepo.update.mock.calls.at(-1)?.[1],
        ).not.toHaveProperty('metadata');
      });
    });

    it('never trusts a client-supplied mention list', async () => {
      // The whole point of resolving server-side: a forged list would let any
      // member push to any other member in a channel they had muted.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'no mentions here',
        metadata: { mentions: ['user-2', 'user-3'] },
      });

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    it('skips the roster lookup entirely when the body has no @', async () => {
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'plain message',
      });

      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('re-resolves mentions on edit', async () => {
      // Without this the stored list describes text that no longer exists:
      // editing someone in never counts toward their badge, and editing them
      // out leaves a mention of a message that no longer names them.
      seedRoster();
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await chatEdits.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'now with @janedoe',
      );

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ mentions: ['user-2'] }),
      );
    });

    it('clears mentions when an edit removes them', async () => {
      seedRoster();
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', 'never mind');

      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ mentions: [] }),
      );
    });

    // #3844: a reply pings the author it quotes, as an @mention does.
    describe('a reply counts as a mention of the quoted author', () => {
      const quoted = (overrides: Partial<ChatMessage> = {}): ChatMessage => ({
        ...baseMessage,
        id: 'msg-quoted',
        sender_id: 'user-2',
        ...overrides,
      });
      const reply = (content = 'agreed') =>
        chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content,
          reply_to_id: 'msg-quoted',
        });
      const stored = () =>
        mockMessageRepo.create.mock.calls.at(-1)?.[0]?.mentions;
      // The reply being edited, and what the quoted message reads as now.
      const editReply = async (
        previousMentions: string[],
        quotedNow: ChatMessage | Error,
        content = 'agreed, edited',
      ) => {
        mockMessageRepo.findById.mockImplementation((id: string) =>
          id === 'msg-quoted'
            ? quotedNow instanceof Error
              ? Promise.reject(quotedNow)
              : Promise.resolve(quotedNow)
            : Promise.resolve({
                ...baseMessage,
                reply_to_id: 'msg-quoted',
                mentions: previousMentions,
              }),
        );
        mockMessageRepo.update.mockResolvedValue(baseMessage);
        await chatEdits.editMessage('msg-1', 'ch-1', 'user-1', content);
        return mockMessageRepo.update.mock.calls.at(-1)?.[1]?.mentions;
      };

      beforeEach(() => {
        seedRoster();
        mockMessageRepo.create.mockResolvedValue(baseMessage);
      });

      it('adds the quoted author to mentions', async () => {
        mockMessageRepo.findById.mockResolvedValue(quoted());
        await reply();
        expect(stored()).toEqual(['user-2']);
      });

      it('lists the author once when the reply also @mentions them', async () => {
        mockMessageRepo.findById.mockResolvedValue(quoted());
        await reply('@janedoe agreed');
        expect(stored()).toEqual(['user-2']);
      });

      it.each([
        ['a reply to yourself', { sender_id: 'user-1' }],
        ['a row with no linked member', { sender_id: null }],
        ['a system row', { sender_id: SYSTEM_SENDER_ID }],
        ['a deleted message', { is_deleted: true }],
      ] as Array<[string, Partial<ChatMessage>]>)(
        'pings nobody for %s',
        async (_label, overrides) => {
          mockMessageRepo.findById.mockResolvedValue(quoted(overrides));
          await reply();
          expect(stored()).toEqual([]);
        },
      );

      it('pings through a block, as a typed @mention does', async () => {
        // Dropping the author would show the replier `mentions: []` where
        // every other reply shows the author: a "who blocked me" oracle.
        // Delivery applies blocks instead (push worker, unread counts).
        mockChatBlocks.listBlockedUserIds.mockResolvedValue(['user-2']);
        mockMessageRepo.findById.mockResolvedValue(quoted());
        await reply();
        expect(stored()).toEqual(['user-2']);
      });

      it('keeps the ping through an edit', async () => {
        await expect(editReply(['user-2'], quoted())).resolves.toEqual([
          'user-2',
        ]);
      });

      it('keeps it even after the quoted message is deleted', async () => {
        await expect(
          editReply(['user-2'], quoted({ is_deleted: true })),
        ).resolves.toEqual(['user-2']);
      });

      it('does not add a ping the send never stored', async () => {
        await expect(editReply([], quoted())).resolves.toEqual([]);
      });

      it('keeps the stored mentions when the quoted message cannot be read', async () => {
        await expect(
          editReply(['user-2'], new Error('pg down')),
        ).resolves.toEqual(['user-2']);
      });

      it('still drops a body mention the edit removed', async () => {
        await expect(
          editReply(['user-3', 'user-2'], quoted(), 'never mind'),
        ).resolves.toEqual(['user-2']);
      });
    });

    it('still sends when the directory lookup fails', async () => {
      // Losing a highlight is acceptable; losing the message is not.
      mockMemberRepo.findChapterMemberIdentities.mockRejectedValue(
        new Error('directory down'),
      );
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await expect(
        chatSends.sendMessage({
          channel_id: 'ch-chan-1',
          chapter_id: 'ch-1',
          sender_id: 'user-1',
          content: 'hey @janedoe',
        }),
      ).resolves.toBeDefined();

      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    // ── #986: the roster fetch is no longer paid per `@` ──────────────────

    it.each([
      ['an email address', 'ping me at paul@example.com'],
      ['a bare @ in prose', 'email me @ noon'],
      ['a leading-@ handle with no letter', 'weird @123 token'],
    ])('issues no roster query for %s', async (_label, content) => {
      // The old gate was `content.includes('@')`, so each of these bought a
      // full chapter roster fetch — plus a second query for every user row —
      // on the send hot path. None of them can resolve to a member.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content,
      });

      expect(mockMemberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    it('resolves a mention in exactly one query', async () => {
      // AC #2. Pinned as a count, not just a shape: the regression this guards
      // is someone reintroducing a roster-then-hydrate pair, which resolves the
      // same mentions and would pass every other test in this block.
      seedRoster();
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'hey @janedoe can you cover?',
      });

      expect(mockMemberRepo.findChapterMemberIdentities).toHaveBeenCalledTimes(
        1,
      );
      expect(mockMemberRepo.findChapterMemberIdentities).toHaveBeenCalledWith(
        'ch-1',
      );
      // The wide roster read is gone from this path entirely.
      expect(mockMemberRepo.findByChapter).not.toHaveBeenCalled();
    });

    it('scopes candidates to the sending chapter', async () => {
      // AC #3. The chapter predicate lives in the repository join now, so the
      // guarantee this pins is that the service still passes the *sending*
      // chapter and never a wider set — a member must not be able to mention
      // someone outside their chapter, since a mention overrides a mute.
      mockMemberRepo.findChapterMemberIdentities.mockResolvedValue([]);
      mockMessageRepo.create.mockResolvedValue(baseMessage);

      await chatSends.sendMessage({
        channel_id: 'ch-chan-1',
        chapter_id: 'ch-1',
        sender_id: 'user-1',
        content: 'hey @janedoe',
      });

      expect(mockMemberRepo.findChapterMemberIdentities).toHaveBeenCalledWith(
        'ch-1',
      );
      expect(mockMessageRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ mentions: [] }),
      );
    });

    it('issues no roster query when an edit removes the last mention', async () => {
      // The edit path re-resolves against the new body, so it inherits the same
      // early return. The new body deliberately still contains an `@` — under
      // the old `content.includes('@')` gate this edit bought a full roster
      // fetch, so a body without one would let this pass either way.
      seedRoster();
      mockMessageRepo.update.mockResolvedValue(baseMessage);

      await chatEdits.editMessage(
        'msg-1',
        'ch-1',
        'user-1',
        'never mind, reach me @ 5pm',
      );

      expect(mockMemberRepo.findChapterMemberIdentities).not.toHaveBeenCalled();
      expect(mockMessageRepo.update).toHaveBeenCalledWith(
        'msg-1',
        expect.objectContaining({ mentions: [] }),
      );
    });
  });
});
