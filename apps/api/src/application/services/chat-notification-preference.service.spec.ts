import { BadRequestException } from '@nestjs/common';
import type { ChatChannel } from '#domain/entities/chat.entity';
import { ChatNotificationPreferenceService } from './chat-notification-preference.service';
import {
  baseChannel,
  createChatServiceFixture,
  type ChatServiceFixture,
} from '#test/helpers/chat-service.fixture';

// Moved out of `chat.service.spec.ts` with the methods (#1380).
describe('ChatNotificationPreferenceService', () => {
  let notificationPreferences: ChatNotificationPreferenceService;
  let mockChannelRepo: ChatServiceFixture['mockChannelRepo'];
  let mockChatNotificationPrefs: ChatServiceFixture['mockChatNotificationPrefs'];

  beforeEach(async () => {
    ({ notificationPreferences, mockChannelRepo, mockChatNotificationPrefs } =
      await createChatServiceFixture());
  });

  describe('setChannelNotificationLevel', () => {
    it('upserts the level for the caller and the given channel', async () => {
      mockChatNotificationPrefs.upsertChannelLevel.mockResolvedValue({
        user_id: 'user-1',
        chapter_id: 'ch-1',
        scope: 'channel',
        scope_id: 'ch-chan-1',
        scope_kind: null,
        level: 'off',
      });

      const result = await notificationPreferences.setChannelNotificationLevel(
        'ch-chan-1',
        'ch-1',
        'user-1',
        'off',
      );

      expect(mockChatNotificationPrefs.upsertChannelLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'ch-chan-1',
        'off',
      );
      expect(result).toEqual({
        channel_id: 'ch-chan-1',
        level: 'off',
      });
    });

    /**
     * The security property of this endpoint. `chat_channels` has RLS enabled
     * with no policies (#1009) and the API holds the `service_role` key, so
     * this application-layer check is the only thing preventing a caller from
     * writing a preference row about a channel they cannot read — which would
     * confirm that channel id exists.
     */
    it('refuses to write a preference for a channel the caller cannot access', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        id: 'ch-private',
        type: 'PRIVATE',
        member_ids: ['someone-else'],
      });

      await expect(
        notificationPreferences.setChannelNotificationLevel(
          'ch-private',
          'ch-1',
          'user-1',
          'off',
        ),
      ).rejects.toThrow();

      expect(
        mockChatNotificationPrefs.upsertChannelLevel,
      ).not.toHaveBeenCalled();
    });

    it('refuses for a channel that does not exist in the chapter', async () => {
      mockChannelRepo.findById.mockResolvedValue(null);

      await expect(
        notificationPreferences.setChannelNotificationLevel(
          'ch-missing',
          'ch-1',
          'user-1',
          'all',
        ),
      ).rejects.toThrow();

      expect(
        mockChatNotificationPrefs.upsertChannelLevel,
      ).not.toHaveBeenCalled();
    });
  });

  describe('clearChannelNotificationLevel ("Follow my setting")', () => {
    it("deletes the caller's row for the channel", async () => {
      mockChatNotificationPrefs.deleteChannelLevel.mockResolvedValue(undefined);

      await expect(
        notificationPreferences.clearChannelNotificationLevel(
          'ch-chan-1',
          'ch-1',
          'user-1',
        ),
      ).resolves.toEqual({ channel_id: 'ch-chan-1' });
      expect(mockChatNotificationPrefs.deleteChannelLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'ch-chan-1',
      );
    });

    it('refuses a channel the caller cannot access', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        id: 'ch-private',
        type: 'PRIVATE',
        member_ids: ['someone-else'],
      });

      await expect(
        notificationPreferences.clearChannelNotificationLevel(
          'ch-private',
          'ch-1',
          'user-1',
        ),
      ).rejects.toThrow();
      expect(
        mockChatNotificationPrefs.deleteChannelLevel,
      ).not.toHaveBeenCalled();
    });
  });

  describe('muteChannel (#7833)', () => {
    const row = (over: Record<string, unknown> = {}) => ({
      user_id: 'user-1',
      chapter_id: 'ch-1',
      scope: 'channel' as const,
      scope_id: 'ch-chan-1',
      scope_kind: null,
      level: 'all' as const,
      ...over,
    });
    const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();

    it('keeps the level the member chose for after the mute', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        row({ level: 'mentions' }),
      ]);
      const until = inAnHour();
      mockChatNotificationPrefs.setChannelMute.mockResolvedValue(
        row({ level: 'mentions', muted_until: until }),
      );

      const before = Date.now();
      const result = await notificationPreferences.muteChannel(
        'ch-chan-1',
        'ch-1',
        'user-1',
        60,
      );

      expect(mockChatNotificationPrefs.setChannelMute).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'ch-chan-1',
        expect.any(String),
        'mentions',
      );
      // The end is reckoned on the server's clock, an hour from now.
      const sent = Date.parse(
        mockChatNotificationPrefs.setChannelMute.mock.calls[0][3],
      );
      expect(sent - before).toBeGreaterThanOrEqual(60 * 60 * 1000);
      expect(sent - before).toBeLessThan(60 * 60 * 1000 + 5000);
      expect(result).toEqual({ channel_id: 'ch-chan-1', muted_until: until });
    });

    it("stores `default` where the member hadn't set the channel", async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([]);
      mockChatNotificationPrefs.setChannelMute.mockResolvedValue(
        row({ level: 'default' }),
      );

      await notificationPreferences.muteChannel(
        'ch-chan-1',
        'ch-1',
        'user-1',
        60,
      );

      expect(mockChatNotificationPrefs.setChannelMute.mock.calls[0][4]).toBe(
        'default',
      );
    });

    it.each([
      ['no time at all', 0],
      ['part of a minute', 1.5],
      ['more than a week', 7 * 24 * 60 + 1],
    ])('refuses %s', async (_name, minutes) => {
      await expect(
        notificationPreferences.muteChannel(
          'ch-chan-1',
          'ch-1',
          'user-1',
          minutes,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(mockChatNotificationPrefs.setChannelMute).not.toHaveBeenCalled();
    });

    it('refuses a channel the caller cannot access', async () => {
      mockChannelRepo.findById.mockResolvedValue({
        ...baseChannel,
        type: 'PRIVATE',
        member_ids: ['someone-else'],
      });
      await expect(
        notificationPreferences.muteChannel('ch-chan-1', 'ch-1', 'user-1', 60),
      ).rejects.toThrow();
      expect(mockChatNotificationPrefs.setChannelMute).not.toHaveBeenCalled();
    });

    it('ending a mute-only row deletes it, so the channel follows again', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        row({ level: 'default', muted_until: inAnHour() }),
      ]);
      await notificationPreferences.unmuteChannel(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );
      expect(mockChatNotificationPrefs.deleteChannelLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'ch-chan-1',
      );
    });

    it("ending a mute keeps the member's own level", async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        row({ level: 'mentions', muted_until: inAnHour() }),
      ]);
      await notificationPreferences.unmuteChannel(
        'ch-chan-1',
        'ch-1',
        'user-1',
      );
      expect(mockChatNotificationPrefs.upsertChannelLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'ch-chan-1',
        'mentions',
      );
      expect(
        mockChatNotificationPrefs.deleteChannelLevel,
      ).not.toHaveBeenCalled();
    });
  });

  describe('getChannelNotificationPreferences', () => {
    const announcements: ChatChannel = {
      ...baseChannel,
      id: 'ch-ann',
      name: 'announcements',
      // As seeded: the announcements default needs a read-only PUBLIC channel.
      is_read_only: true,
    };
    const audit: ChatChannel = {
      ...baseChannel,
      id: 'ch-audit',
      name: 'chapter-audit',
    };

    it('reports a running mute-only row as muted, not as a level the member set (#7833)', async () => {
      const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'channel',
          scope_id: 'ch-chan-1',
          level: 'default',
          muted_until: until,
        },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

      const [result] =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toMatchObject({
        channel_id: 'ch-chan-1',
        level: 'off',
        set_on_channel: false,
        follow_level: 'all',
        muted_until: until,
      });
    });

    /**
     * The endpoint answers "what will this channel actually do", not "what rows
     * exist". Returning only stored rows made the web control assume `mentions`
     * everywhere, which is wrong for the two channels `DEFAULT_CHANNELS` seeds
     * into every chapter — and the popover then swallowed the corrective click
     * because the option it showed as current already looked selected.
     */
    it('resolves every accessible channel to its effective level, not just stored rows', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([]);
      mockChannelRepo.findByChapter.mockResolvedValue([
        baseChannel,
        announcements,
        audit,
      ]);

      const result =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toEqual([
        // With no rows the member is on Every message (2026-12-02), which
        // decides #general; the announcements channel and #chapter-audit keep
        // their own defaults.
        {
          channel_id: 'ch-chan-1',
          level: 'all',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: true,
          muted_until: null,
        },
        {
          channel_id: 'ch-ann',
          level: 'all',
          from_chapter_level: false,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: false,
          muted_until: null,
        },
        {
          channel_id: 'ch-audit',
          level: 'off',
          from_chapter_level: false,
          set_on_channel: false,
          follow_level: 'off',
          follow_from_chapter_level: false,
          muted_until: null,
        },
      ]);
    });

    it('lets a stored row override the channel default', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'channel',
          scope_id: 'ch-ann',
          scope_kind: null,
          level: 'off',
        },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([
        baseChannel,
        announcements,
      ]);

      const result =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      // `announcements` defaults to `all`; the stored `off` must win.
      expect(result).toEqual([
        {
          channel_id: 'ch-chan-1',
          level: 'all',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: true,
          muted_until: null,
        },
        {
          channel_id: 'ch-ann',
          level: 'off',
          from_chapter_level: false,
          set_on_channel: true,
          follow_level: 'all',
          follow_from_chapter_level: false,
          muted_until: null,
        },
      ]);
    });

    /**
     * The negative control for the authorization filter.
     *
     * This deliberately models a channel that **exists in the chapter and is
     * unreadable**, not one that has been deleted. An earlier version of this
     * test omitted the channel from `findByChapter` entirely, which made it
     * invisible before the read predicate ever ran — so it would still have
     * passed if the predicate were downgraded to plain chapter scoping, and it
     * did not test the thing the service comment and the spec both justify the
     * filter with ("a preference row survives losing access to its channel").
     *
     * `ch-secret` is PRIVATE with a `member_ids` the caller is not in, so only
     * `canAccessChannel` excludes it. Negative-controlled: replacing
     * `filterAccessibleChannels` with a chapter-only filter fails this test.
     */
    it('excludes a channel that exists in the chapter but the caller cannot read', async () => {
      const secret: ChatChannel = {
        ...baseChannel,
        id: 'ch-secret',
        name: 'exec-only',
        type: 'PRIVATE',
        member_ids: ['someone-else'],
      };
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'channel',
          scope_id: 'ch-secret',
          scope_kind: null,
          level: 'off',
        },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([baseChannel, secret]);

      const result =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toEqual([
        {
          channel_id: 'ch-chan-1',
          level: 'all',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: true,
          muted_until: null,
        },
      ]);
      expect(result.some((r) => r.channel_id === 'ch-secret')).toBe(false);
    });

    it('returns an empty list when the caller can read no channels', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([]);
      mockChannelRepo.findByChapter.mockResolvedValue([]);

      await expect(
        notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        ),
      ).resolves.toEqual([]);
    });

    /**
     * Regression for the defect #500 introduced: making the kind arm writable
     * broke an assumption this endpoint had silently relied on. It read only
     * `scope='channel'` rows, so a kind override — impossible to store before
     * #500 — left it reporting the pre-#500 answer while the worker applied
     * the override. The mute UI would show every channel unmuted while nothing
     * was being delivered, which is the exact disagreement this endpoint
     * resolves defaults server-side to prevent.
     */
    it('honours a kind override for channels with no channel-scoped row', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'kind',
          scope_id: null,
          scope_kind: 'text',
          level: 'off',
        },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

      const result =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toEqual([
        {
          channel_id: baseChannel.id,
          level: 'off',
          from_chapter_level: false,
          set_on_channel: false,
          follow_level: 'off',
          follow_from_chapter_level: false,
          muted_until: null,
        },
      ]);
    });

    it('says what following would give, and when a running mute ends (#7833)', async () => {
      const until = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'channel',
          scope_id: baseChannel.id,
          scope_kind: null,
          level: 'all',
          muted_until: until,
        },
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'chapter',
          scope_id: null,
          scope_kind: null,
          level: 'mentions',
        },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

      const result =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toEqual([
        {
          channel_id: baseChannel.id,
          level: 'off',
          from_chapter_level: false,
          set_on_channel: true,
          follow_level: 'mentions',
          follow_from_chapter_level: true,
          muted_until: until,
        },
      ]);
    });

    /** Precedence is channel-pref ▶ kind-pref ▶ chapter-wide ▶ default. */
    it('lets a channel-scoped row outrank a kind override', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'channel',
          scope_id: baseChannel.id,
          scope_kind: null,
          level: 'all',
        },
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'kind',
          scope_id: null,
          scope_kind: 'text',
          level: 'off',
        },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

      const result =
        await notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toEqual([
        {
          channel_id: baseChannel.id,
          level: 'all',
          from_chapter_level: false,
          set_on_channel: true,
          follow_level: 'off',
          follow_from_chapter_level: false,
          muted_until: null,
        },
      ]);
    });
  });

  describe('setKindNotificationLevel', () => {
    it('upserts the level for the caller and the given kind', async () => {
      mockChatNotificationPrefs.upsertKindLevel.mockResolvedValue({
        user_id: 'user-1',
        chapter_id: 'ch-1',
        scope: 'kind',
        scope_id: null,
        scope_kind: 'system_audit',
        level: 'all',
      });

      const result = await notificationPreferences.setKindNotificationLevel(
        'ch-1',
        'user-1',
        'system_audit',
        'all',
      );

      expect(mockChatNotificationPrefs.upsertKindLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'system_audit',
        'all',
      );
      expect(result).toEqual({ kind: 'system_audit', level: 'all' });
    });

    /**
     * `imported` is refused specifically, not merely absent from the list.
     * `ChatPushWorkerService.handleMessage` returns on that kind before it
     * loads the roster and `decidePush` refuses it ahead of the mention
     * override, so a stored row could never be consulted — accepting the
     * write would persist a setting that silently does nothing.
     */
    it('refuses `imported`, the one kind with no opt-in', async () => {
      await expect(
        notificationPreferences.setKindNotificationLevel(
          'ch-1',
          'user-1',
          'imported',
          'all',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockChatNotificationPrefs.upsertKindLevel).not.toHaveBeenCalled();
    });

    /**
     * `chat_messages.kind` carries no CHECK constraint (it is `text not null
     * default 'text'`), so without this guard the database would happily
     * store a preference for an invented kind that matches no message ever.
     */
    it('refuses a kind that is not a known chat message kind', async () => {
      await expect(
        notificationPreferences.setKindNotificationLevel(
          'ch-1',
          'user-1',
          'sytsem_audit',
          'off',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockChatNotificationPrefs.upsertKindLevel).not.toHaveBeenCalled();
    });

    it('keys the row on the authenticated user, never a caller-supplied id', async () => {
      mockChatNotificationPrefs.upsertKindLevel.mockResolvedValue({
        user_id: 'user-1',
        chapter_id: 'ch-1',
        scope: 'kind',
        scope_id: null,
        scope_kind: 'poll',
        level: 'off',
      });

      await notificationPreferences.setKindNotificationLevel(
        'ch-1',
        'user-1',
        'poll',
        'off',
      );

      const [userIdArg] =
        mockChatNotificationPrefs.upsertKindLevel.mock.calls[0];
      expect(userIdArg).toBe('user-1');
    });
  });

  describe('getKindNotificationPreferences', () => {
    it('returns the stored override for a kind the caller has set', async () => {
      mockChatNotificationPrefs.findKindPreferencesForUser.mockResolvedValue([
        {
          user_id: 'user-1',
          chapter_id: 'ch-1',
          scope: 'kind',
          scope_id: null,
          scope_kind: 'poll',
          level: 'off',
        },
      ]);

      const result =
        await notificationPreferences.getKindNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toContainEqual({ kind: 'poll', level: 'off' });
    });

    /**
     * The endpoint reports overrides, not effective levels. Filling in a
     * default here would be a fabrication: what a kind falls back to depends
     * on the channel a message lands in, so there is no chapter-wide default
     * to state. Reporting `mentions` for `announcement` would also be wrong
     * for the seeded `#announcements` channel, which resolves `all`.
     */
    it('reports null, not a fabricated default, for an unset kind', async () => {
      mockChatNotificationPrefs.findKindPreferencesForUser.mockResolvedValue(
        [],
      );

      const result =
        await notificationPreferences.getKindNotificationPreferences(
          'ch-1',
          'user-1',
        );

      expect(result).toContainEqual({ kind: 'text', level: null });
      expect(result).toContainEqual({ kind: 'announcement', level: null });
      expect(result).toContainEqual({ kind: 'system_audit', level: null });
      expect(result.every((r) => r.level === null)).toBe(true);
    });

    /**
     * Neither may be presented as changeable: `imported` because the worker
     * refuses it before any preference is read, `loading` because it is an
     * internal placeholder rather than a category a member receives.
     */
    it('never lists `imported` or `loading`', async () => {
      const result =
        await notificationPreferences.getKindNotificationPreferences(
          'ch-1',
          'user-1',
        );

      const kinds = result.map((r) => r.kind);
      expect(kinds).not.toContain('imported');
      expect(kinds).not.toContain('loading');
      expect(result).not.toHaveLength(0);
    });

    it('surfaces a repository failure rather than reporting every kind as unset', async () => {
      mockChatNotificationPrefs.findKindPreferencesForUser.mockRejectedValue(
        new Error('db down'),
      );

      await expect(
        notificationPreferences.getKindNotificationPreferences(
          'ch-1',
          'user-1',
        ),
      ).rejects.toThrow('db down');
    });
  });

  describe('clearKindNotificationLevel', () => {
    it('deletes the override, scoped to the caller and chapter', async () => {
      mockChatNotificationPrefs.deleteKindLevel.mockResolvedValue(undefined);

      const result = await notificationPreferences.clearKindNotificationLevel(
        'ch-1',
        'user-1',
        'poll',
      );

      expect(mockChatNotificationPrefs.deleteKindLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'poll',
      );
      expect(result).toEqual({ kind: 'poll', level: null });
    });

    it('validates the kind, so a typo cannot silently delete nothing', async () => {
      await expect(
        notificationPreferences.clearKindNotificationLevel(
          'ch-1',
          'user-1',
          'sytsem_audit',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockChatNotificationPrefs.deleteKindLevel).not.toHaveBeenCalled();
    });

    /**
     * Deliberately NOT symmetric with the setter, which refuses these. A row
     * for a kind that has since left the settable set is exactly the state
     * this route exists to clear: refusing it here would strand the row,
     * unreachable by both routes, while the worker went on consulting it.
     */
    it('clears a kind that is no longer settable, so no row is ever stranded', async () => {
      mockChatNotificationPrefs.deleteKindLevel.mockResolvedValue(undefined);

      await expect(
        notificationPreferences.clearKindNotificationLevel(
          'ch-1',
          'user-1',
          'loading',
        ),
      ).resolves.toEqual({ kind: 'loading', level: null });

      expect(mockChatNotificationPrefs.deleteKindLevel).toHaveBeenCalledWith(
        'user-1',
        'ch-1',
        'loading',
      );
    });

    it('still refuses a string that is not a message kind at all', async () => {
      await expect(
        notificationPreferences.clearKindNotificationLevel(
          'ch-1',
          'user-1',
          'not_a_kind',
        ),
      ).rejects.toThrow(BadRequestException);

      expect(mockChatNotificationPrefs.deleteKindLevel).not.toHaveBeenCalled();
    });
  });

  describe('chapter-wide chat level (#3840)', () => {
    const chapterRow = {
      user_id: 'user-1',
      chapter_id: 'chapter-1',
      scope: 'chapter' as const,
      scope_id: null,
      scope_kind: null,
      level: 'mentions' as const,
    };

    it('reads no row as every: everyone starts on Every message (2026-12-02)', async () => {
      await expect(
        notificationPreferences.getChapterChatLevel('chapter-1', 'user-1'),
      ).resolves.toEqual({ level: 'every' });
    });

    it('reads a stored default row as all, "Each channel\'s default"', async () => {
      mockChatNotificationPrefs.findChapterPreferencesForUser.mockResolvedValue(
        [{ ...chapterRow, level: 'default' as const }],
      );
      await expect(
        notificationPreferences.getChapterChatLevel('chapter-1', 'user-1'),
      ).resolves.toEqual({ level: 'all' });
    });

    it('reads a stored mentions row', async () => {
      mockChatNotificationPrefs.findChapterPreferencesForUser.mockResolvedValue(
        [chapterRow],
      );
      await expect(
        notificationPreferences.getChapterChatLevel('chapter-1', 'user-1'),
      ).resolves.toEqual({ level: 'mentions' });
    });

    it('reads a stored all row as every (#6372)', async () => {
      mockChatNotificationPrefs.findChapterPreferencesForUser.mockResolvedValue(
        [{ ...chapterRow, level: 'all' as const }],
      );
      await expect(
        notificationPreferences.getChapterChatLevel('chapter-1', 'user-1'),
      ).resolves.toEqual({ level: 'every' });
    });

    it('stores every as an all row (#6372)', async () => {
      await expect(
        notificationPreferences.setChapterChatLevel(
          'chapter-1',
          'user-1',
          'every',
        ),
      ).resolves.toEqual({ level: 'every' });
      expect(mockChatNotificationPrefs.upsertChapterLevel).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        'all',
      );
    });

    it('marks a channel Every message raised (#6372)', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        { ...chapterRow, level: 'all' as const },
      ]);
      mockChannelRepo.findByChapter.mockResolvedValue([
        { ...baseChannel, name: 'rush' },
      ]);

      await expect(
        notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        ),
      ).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          level: 'all',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'all',
          follow_from_chapter_level: true,
          muted_until: null,
        },
      ]);
    });

    it('refuses to report a stored off as all', async () => {
      mockChatNotificationPrefs.findChapterPreferencesForUser.mockResolvedValue(
        [{ ...chapterRow, level: 'off' as never }],
      );
      await expect(
        notificationPreferences.getChapterChatLevel('chapter-1', 'user-1'),
      ).rejects.toThrow(/cannot report/);
    });

    it('stores mentions, and all as a default row', async () => {
      await notificationPreferences.setChapterChatLevel(
        'chapter-1',
        'user-1',
        'mentions',
      );
      expect(mockChatNotificationPrefs.upsertChapterLevel).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        'mentions',
      );
      await expect(
        notificationPreferences.setChapterChatLevel(
          'chapter-1',
          'user-1',
          'all',
        ),
      ).resolves.toEqual({ level: 'all' });
      // A phone build from before 2026-12-02 sends `all` for "All messages",
      // which it describes as each channel at its default: it keeps meaning that.
      expect(mockChatNotificationPrefs.upsertChapterLevel).toHaveBeenCalledWith(
        'user-1',
        'chapter-1',
        'default',
      );
    });

    it('marks a channel the chapter level lowered', async () => {
      mockChatNotificationPrefs.findPreferencesForUser.mockResolvedValue([
        chapterRow,
      ]);
      // `baseChannel` is #general, all by default, so the chapter row lowers it.
      mockChannelRepo.findByChapter.mockResolvedValue([baseChannel]);

      await expect(
        notificationPreferences.getChannelNotificationPreferences(
          'ch-1',
          'user-1',
        ),
      ).resolves.toEqual([
        {
          channel_id: baseChannel.id,
          level: 'mentions',
          from_chapter_level: true,
          set_on_channel: false,
          follow_level: 'mentions',
          follow_from_chapter_level: true,
          muted_until: null,
        },
      ]);
    });
  });
});
