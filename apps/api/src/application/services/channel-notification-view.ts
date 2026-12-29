import type { ChatNotificationPreferenceRow } from '#domain/repositories/chat-notification-preference.repository.interface';
import {
  muteIsRunning,
  resolveLevelWithSource,
  type PushRuleChannel,
} from './push-rules';

/**
 * What a channel does for an ordinary message, as its notification menu shows
 * it. The push worker's own `resolveLevelWithSource` decides it, so a menu and
 * the pushes can't disagree.
 */
export function channelNotificationView(
  channel: PushRuleChannel,
  preferences: ChatNotificationPreferenceRow[],
  now: number,
) {
  const { level, source } = resolveLevelWithSource(
    channel,
    'text',
    preferences,
    now,
  );
  const own = preferences.find(
    (p) => p.scope === 'channel' && p.scope_id === channel.id,
  );
  // What "Follow my setting" would give this channel: the same chain with the
  // member's own row for it left out (#7833: the menu says what following
  // means, not "Your choice in Settings").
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
    muted_until: muteIsRunning(own, now) ? (own?.muted_until ?? null) : null,
  };
}

export type ChannelNotificationView = ReturnType<
  typeof channelNotificationView
>;
