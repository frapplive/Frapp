import { eventOthersInvited, parseChannelListEntry } from '@repo/validation';
import type { ChatChannel } from '../entities/chat.entity';
import type { Event } from '../entities/event.entity';
import type { Role } from '../entities/role.entity';

/**
 * Which chat channel an event shows in (#7689,
 * `spec/behavior/events.md` § Shows in a channel): a channel's header shows
 * its next meeting. Pure: the caller reads the events, the channels and the
 * roles, and gates each event on the viewer's own read access.
 *
 * An event names its channel (`shows_in_channel_id`: an officer's pick, or
 * the channel it was made from), or the **same people rule** decides (Paul,
 * 2026-12-11): the event shows in the one channel whose readers are exactly
 * the people it invites.
 *
 * - By role: the event invites only roles (everyone else is not invited, and
 *   it names nobody one by one), and those roles are the roles the channel's
 *   who-can-see list admits, a tier counted as every role in it.
 * - By person: the event invites only people it names, and they are a
 *   private channel's members.
 *
 * An event open to the whole chapter matches nothing, since every open
 * channel would fit. A list that names a pledge class group can't be
 * compared with roles and matches nothing. Two channels with the same
 * readers both match, and then neither shows it until an officer picks one.
 */

type EventAudience = Pick<
  Event,
  | 'required_role_ids'
  | 'optional_role_ids'
  | 'required_user_ids'
  | 'optional_user_ids'
  | 'excluded_user_ids'
  | 'others_invited'
  | 'no_base_role'
>;

type ChannelAudience = Pick<
  ChatChannel,
  'id' | 'type' | 'who_can_see' | 'member_ids'
>;

type RoleTier = Pick<Role, 'id' | 'tier_id'>;

const key = (ids: Iterable<string>): string =>
  [...new Set([...ids].map((id) => id.toLowerCase()))].sort().join(',');

/**
 * The people an event invites, as something a channel's readers can be
 * compared with: `role:` and the invited roles, `user:` and the invited
 * people, or `null` when it is neither purely one nor the other.
 */
export function eventAudienceKey(event: EventAudience): string | null {
  // Open to everyone else: no one channel is "its" channel.
  if (eventOthersInvited(event)) return null;
  // Members with no base role are no role a channel's list can name (#8816).
  if ((event.no_base_role ?? 'not_invited') !== 'not_invited') return null;
  const roles = [
    ...(event.required_role_ids ?? []),
    ...(event.optional_role_ids ?? []),
  ];
  const people = [
    ...(event.required_user_ids ?? []),
    ...(event.optional_user_ids ?? []),
  ];
  const leftOut = event.excluded_user_ids ?? [];
  if (roles.length > 0 && people.length === 0 && leftOut.length === 0) {
    return `role:${key(roles)}`;
  }
  if (people.length > 0 && roles.length === 0) return `user:${key(people)}`;
  return null;
}

/** A channel's readers in the same spelling, or `null` when it has no such list. */
export function channelAudienceKey(
  channel: ChannelAudience,
  roles: readonly RoleTier[],
): string | null {
  if (channel.type === 'PRIVATE') {
    const members = channel.member_ids ?? [];
    return members.length > 0 ? `user:${key(members)}` : null;
  }
  if (channel.type !== 'PUBLIC' && channel.type !== 'ROLE_GATED') return null;
  // Null is everyone in the chapter; an empty list admits nobody.
  if (!channel.who_can_see || channel.who_can_see.length === 0) return null;
  const admittedRoles: string[] = [];
  const admittedUsers: string[] = [];
  for (const entry of channel.who_can_see) {
    const parsed = parseChannelListEntry(entry.toLowerCase());
    if (!parsed || parsed.kind === 'group') return null;
    if (parsed.kind === 'user') {
      admittedUsers.push(parsed.id);
    } else if (parsed.kind === 'role') {
      admittedRoles.push(parsed.id);
    } else {
      admittedRoles.push(
        ...roles
          .filter((role) => role.tier_id?.toLowerCase() === parsed.id)
          .map((role) => role.id),
      );
    }
  }
  if (admittedUsers.length > 0 && admittedRoles.length > 0) return null;
  if (admittedUsers.length > 0) return `user:${key(admittedUsers)}`;
  return admittedRoles.length > 0 ? `role:${key(admittedRoles)}` : null;
}

/**
 * The channel `event` shows in among `channels`, or `null`: the one it
 * names when that is among them, else the single channel the same people
 * rule matches. `channels` are the ones the viewer can read, so a named
 * channel the viewer can't read shows the event nowhere for them.
 */
export function channelOfEvent(
  event: EventAudience & Pick<Event, 'shows_in_channel_id'>,
  channels: readonly ChannelAudience[],
  roles: readonly RoleTier[],
): string | null {
  if (event.shows_in_channel_id) {
    return channels.some((channel) => channel.id === event.shows_in_channel_id)
      ? event.shows_in_channel_id
      : null;
  }
  const audience = eventAudienceKey(event);
  if (!audience) return null;
  const matches = channels.filter(
    (channel) => channelAudienceKey(channel, roles) === audience,
  );
  return matches.length === 1 ? matches[0].id : null;
}

/**
 * Each channel's next meeting: of `events` (already the ones the viewer may
 * read), the earliest that hasn't ended at `now`, per channel it shows in.
 */
export function nextMeetingByChannel<
  E extends EventAudience &
    Pick<Event, 'shows_in_channel_id' | 'start_time' | 'end_time'>,
>(
  events: readonly E[],
  channels: readonly ChannelAudience[],
  roles: readonly RoleTier[],
  now: Date,
): Map<string, E> {
  const next = new Map<string, E>();
  for (const event of events) {
    if (Date.parse(event.end_time) <= now.getTime()) continue;
    const channelId = channelOfEvent(event, channels, roles);
    if (!channelId) continue;
    const held = next.get(channelId);
    if (!held || Date.parse(event.start_time) < Date.parse(held.start_time)) {
      next.set(channelId, event);
    }
  }
  return next;
}
