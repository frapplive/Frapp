import { useChannelMembers } from "@repo/hooks";
import { isDirectChannel } from "@repo/validation";
import type { ScreenChannel } from "./screen-channel";

/**
 * How many can read a conversation, for a poll's "24 of 47 voted": a
 * channel's readers, a direct conversation's own people, as on web; `null`
 * while that isn't known. The channel and a thread over it read the same
 * count, from the same query.
 */
export function useReaderCount(channel: ScreenChannel): number | null {
  const direct = isDirectChannel(channel);
  const members = useChannelMembers(channel.id, { enabled: !direct });
  if (direct) return channel.member_ids?.length ?? null;
  return members.data ? (members.data as unknown[]).length : null;
}
