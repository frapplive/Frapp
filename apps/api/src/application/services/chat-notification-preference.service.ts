import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  CHAT_CHANNEL_REPOSITORY,
  type IChatChannelRepository,
} from '#domain/repositories/chat.repository.interface';
import { ChannelAccessService } from './channel-access.service';
import {
  CHAT_NOTIFICATION_PREFERENCE_REPOSITORY,
  type IChatNotificationPreferenceRepository,
} from '#domain/repositories/chat-notification-preference.repository.interface';
import type { ChatNotificationLevel } from '#domain/entities/chat-notification-preference.entity';
import type { ChatChapterLevel } from '@repo/validation';
import { muteIsRunning, resolveLevelWithSource } from './push-rules';
import { ServerError } from '#domain/errors/domain-error';

/**
 * A member's own chat notification levels: per channel (#296), per message
 * kind (#500), and chapter-wide (#3840).
 *
 * Split out of `ChatService` (#1380). It shares nothing with the chat hot path
 * but the channel-access check, and it answers with the push worker's own
 * `resolveLevel`, so what a member sees here is what the worker does.
 */
@Injectable()
export class ChatNotificationPreferenceService {
  constructor(
    @Inject(CHAT_CHANNEL_REPOSITORY)
    private readonly channelRepo: IChatChannelRepository,
    private readonly channelAccess: ChannelAccessService,
    @Inject(CHAT_NOTIFICATION_PREFERENCE_REPOSITORY)
    private readonly chatNotificationPrefs: IChatNotificationPreferenceRepository,
  ) {}

  /**
   * The caller's EFFECTIVE channel-scoped notification levels (#296).
   *
   * Returned as its own collection rather than folded into the channel payload,
   * matching how unread counts are served. `channel-list.tsx` documents why: an
   * `unread_count?` field once sat on the channel type "populated by future
   * unread tracking", nothing ever populated it, and the badge reading it could
   * never render. `muted` was the second field in that state until this slice.
   *
   * **Effective, not stored — and that distinction is the whole point.** An
   * earlier cut of this returned only rows that exist in
   * `chat_notification_preferences`, leaving the client to assume `mentions`
   * for everything else. That is wrong for exactly the channels members most
   * want to turn down: `defaultLevelFor` sends `#general` and `#announcements`
   * to `all` and `#chapter-audit` to `off`, all three are seeded into every
   * chapter by `DEFAULT_CHANNELS`, and officers can set any channel's default
   * (#2771). The control would then have shown "Only @mentions" on a
   * channel actually pushing every message at URGENT, and — because the popover
   * suppresses a write for the option already displayed as current — the single
   * most natural corrective click did nothing at all.
   *
   * Resolving the default here rather than in the client keeps ONE
   * implementation of it, the one `push-rules.ts` already uses to decide real
   * pushes and that `push-rules.spec.ts` already pins. A second copy in web
   * could drift from the worker, and a UI that disagrees with the worker about
   * whether you are muted is worse than no UI.
   *
   * Only channels the caller can still read are returned. A preference row
   * survives losing access to its channel — leaving a private channel does not
   * delete the mute row — so keying the response off stored rows would let a
   * caller enumerate channel ids they can no longer read. Driving it off the
   * accessible channel list instead makes that impossible by construction.
   *
   * **Cost, stated rather than hidden.** This deliberately gives up the old
   * `if (rows.length === 0) return []` short-circuit, so every call now loads
   * the chapter's channels and runs the read predicate — the same work
   * `getUnreadCounts` already does per request — even for the majority of
   * members who have muted nothing. That is inherent to the contract: you
   * cannot report a channel's default without knowing the channel. It is
   * affordable because the web client's query key was simultaneously lifted
   * out of the `["channels"]` prefix, so this stopped being invalidated twice
   * on every channel switch; the per-call cost went up and the call count went
   * down. If it ever does show up, the fix is a projection on `findByChapter`
   * (`resolveLevel` reads `id`, `name`, `type`, `is_read_only` and
   * `default_notification_level`), not a return to guessing defaults
   * client-side.
   */
  async getChannelNotificationPreferences(chapterId: string, userId: string) {
    // BOTH arms are loaded, not just the channel one. Kind-scoped rows became
    // writable in #500, and `resolveLevel` consults them whenever a channel has
    // no row of its own (in a DM, only a louder one counts) — so reading only
    // the channel arm would report the pre-#500 answer. A member who sets the
    // `text` kind to `off` would see every channel rendered `mentions` here
    // while the worker pushed nothing, which is exactly the "UI that disagrees
    // with the worker about whether you are muted" this method's contract
    // exists to prevent.
    //
    // The chapter-wide row (#3840) joins them for the same reason: it decides
    // a channel the member has not set, and the UI labels that "your default".
    const [preferences, channels] = await Promise.all([
      this.chatNotificationPrefs.findPreferencesForUser(userId, chapterId),
      this.channelRepo.findByChapter(chapterId),
    ]);

    const accessible = await this.channelAccess.filterAccessibleChannels(
      chapterId,
      userId,
      channels,
    );
    if (accessible.length === 0) return [];

    // Delegated to the worker's own `resolveLevel` rather than reimplementing
    // channel-pref ▶ kind-pref ▶ chapter-wide ▶ default here. The previous local version
    // silently fell out of step with the worker the moment the kind arm gained
    // a write path; sharing the function makes that class of drift structural
    // rather than something a reviewer has to notice.
    //
    // `'text'` is the ordinary-message kind: this endpoint answers "what does
    // this channel do for an ordinary message", not "what would this one
    // message do".
    const now = Date.now();
    return accessible.map((channel) => {
      const { level, source } = resolveLevelWithSource(
        channel,
        'text',
        preferences,
        now,
      );
      const own = preferences.find(
        (p) => p.scope === 'channel' && p.scope_id === channel.id,
      );
      // What "Follow my setting" would give this channel: the same chain
      // with the member's own row for it left out (#7833: the menu says
      // what following means, not "Your choice in Settings").
      const follow = own
        ? resolveLevelWithSource(
            channel,
            'text',
            preferences.filter((p) => p !== own),
            now,
          )
        : { level, source };
      return {
        channel_id: channel.id,
        level,
        from_chapter_level: source === 'chapter',
        // A mute-only row (`default`, #7833) isn't a level the member set:
        // Settings' "Conversations you changed" counts only those.
        set_on_channel: source === 'channel' && own?.level !== 'default',
        follow_level: follow.level,
        follow_from_chapter_level: follow.source === 'chapter',
        muted_until: muteIsRunning(own, now)
          ? (own?.muted_until ?? null)
          : null,
      };
    });
  }

  /**
   * The caller's chapter-wide chat level (#3840, #6372). Since 2026-12-02
   * (Paul's pick on 11-30) no row is `every`, "Every message", which every
   * member starts on; a stored `all` is `every` too, an explicit choice of it.
   * A stored `default` is `all`, "Each channel's default" (the wire name
   * predates the change and is kept for phone builds already shipped).
   */
  async getChapterChatLevel(
    chapterId: string,
    userId: string,
  ): Promise<{ level: ChatChapterLevel }> {
    const rows = await this.chatNotificationPrefs.findChapterPreferencesForUser(
      userId,
      chapterId,
    );
    const stored = rows[0]?.level;
    // A stored `off` (the CHECK allows it, for a later "Off") is writable by
    // nothing here, and must not read back as a choice while the worker
    // silences every channel, so it fails loudly instead.
    if (stored === undefined || stored === 'all') return { level: 'every' };
    if (stored === 'default') return { level: 'all' };
    if (stored === 'mentions') return { level: 'mentions' };
    throw new ServerError(
      `chat-prefs: chapter row for user ${userId} holds '${stored}', ` +
        'which this API cannot report',
    );
  }

  /**
   * Set it: `every` stores `level='all'`, `all` ("Each channel's default")
   * stores `level='default'`, and `mentions` stores `mentions`. Every choice
   * is stored rather than deleted, so a member who chose keeps their choice if
   * the never-chosen default moves again. Keyed on the authenticated
   * `userId`, like every setter here.
   *
   * A phone build from before 2026-12-02 offers "All messages", described as
   * each channel at its default, and sends `all`: it keeps meaning that.
   */
  async setChapterChatLevel(
    chapterId: string,
    userId: string,
    level: ChatChapterLevel,
  ): Promise<{ level: ChatChapterLevel }> {
    await this.chatNotificationPrefs.upsertChapterLevel(
      userId,
      chapterId,
      CHAPTER_LEVEL_STORED[level],
    );
    return { level };
  }

  /**
   * Set the caller's notification level for one channel.
   *
   * `assertChannelAccess` first, for the same reason `ChatService.markChannelRead`
   * does it:
   * `chat_channels` has RLS enabled with no policies (#1009) and the API holds
   * the `service_role` key, so this application-layer check is the only thing
   * stopping a caller from writing a preference row about a private channel or
   * a DM they are not part of — which would confirm that channel id exists.
   *
   * The row is keyed on `userId` from the authenticated request, never from the
   * body: a mute is per-user, and accepting a caller-supplied user id would let
   * any member silence another member's notifications.
   */
  async setChannelNotificationLevel(
    channelId: string,
    chapterId: string,
    userId: string,
    level: ChatNotificationLevel,
  ) {
    await this.channelAccess.assertChannelAccess(channelId, chapterId, userId);
    const row = await this.chatNotificationPrefs.upsertChannelLevel(
      userId,
      chapterId,
      channelId,
      level,
    );
    return { channel_id: channelId, level: row.level };
  }

  /**
   * "Follow my setting": drop the caller's own level for one channel, so it
   * follows their chapter-wide level again (2026-12-02). Without this, a
   * channel set once could never go back to following Settings. Access is
   * checked first, as for the setter; clearing a level that is not set
   * succeeds.
   */
  async clearChannelNotificationLevel(
    channelId: string,
    chapterId: string,
    userId: string,
  ) {
    await this.channelAccess.assertChannelAccess(channelId, chapterId, userId);
    await this.chatNotificationPrefs.deleteChannelLevel(
      userId,
      chapterId,
      channelId,
    );
    return { channel_id: channelId };
  }

  /**
   * Mute one channel for the caller for `minutes` (#7833: "Mute for 1 hour",
   * "8 hours", "a day" from the channel's menu). The channel is quiet until
   * then and goes back by itself: to the level the member had chosen for it,
   * or to following their setting where they had chosen none.
   *
   * The end is reckoned here, on the server's clock, so a phone whose clock
   * is off still mutes for the length picked. At most {@link MAX_MUTE_MS}: a
   * longer quiet is the channel's Muted level, which doesn't end by itself.
   */
  async muteChannel(
    channelId: string,
    chapterId: string,
    userId: string,
    minutes: number,
  ) {
    const length = minutes * 60 * 1000;
    if (!Number.isInteger(minutes) || minutes < 1 || length > MAX_MUTE_MS) {
      throw new BadRequestException(
        'minutes must be a whole number from 1 to 7 days',
      );
    }
    const at = Date.now() + length;
    await this.channelAccess.assertChannelAccess(channelId, chapterId, userId);
    const rows = await this.chatNotificationPrefs.findPreferencesForUser(
      userId,
      chapterId,
    );
    const own = rows.find(
      (row) => row.scope === 'channel' && row.scope_id === channelId,
    );
    const row = await this.chatNotificationPrefs.setChannelMute(
      userId,
      chapterId,
      channelId,
      new Date(at).toISOString(),
      own?.level ?? 'default',
    );
    return { channel_id: channelId, muted_until: row.muted_until ?? null };
  }

  /**
   * End the caller's mute on one channel now. The channel goes back to what
   * it would have done when the mute ended. Ending a mute that isn't there
   * succeeds.
   */
  async unmuteChannel(channelId: string, chapterId: string, userId: string) {
    await this.channelAccess.assertChannelAccess(channelId, chapterId, userId);
    const rows = await this.chatNotificationPrefs.findPreferencesForUser(
      userId,
      chapterId,
    );
    const own = rows.find(
      (row) => row.scope === 'channel' && row.scope_id === channelId,
    );
    if (own?.level === 'default') {
      await this.chatNotificationPrefs.deleteChannelLevel(
        userId,
        chapterId,
        channelId,
      );
    } else if (own?.muted_until) {
      await this.chatNotificationPrefs.upsertChannelLevel(
        userId,
        chapterId,
        channelId,
        own.level,
      );
    }
    return { channel_id: channelId, muted_until: null };
  }
}

/** The longest a timed mute may run: a week. */
export const MAX_MUTE_MS = 7 * 24 * 60 * 60 * 1000;

/** What each wire chapter level stores in `chat_notification_preferences.level`. */
const CHAPTER_LEVEL_STORED: Record<
  ChatChapterLevel,
  'all' | 'default' | 'mentions'
> = {
  every: 'all',
  all: 'default',
  mentions: 'mentions',
};
