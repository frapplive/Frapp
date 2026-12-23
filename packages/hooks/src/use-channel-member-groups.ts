import { useMemo } from "react";
import {
  filterChannelMembers,
  groupChannelMembersByTier,
  MEMBER_SEARCH_THRESHOLD,
} from "./channel-members";
import { memberLabel } from "./display-names";
import { useChannelMembers } from "./use-chat";
import { useMemberDisplayNames } from "./use-members";

/** One reader of a channel, as a members list draws them. */
export type ChannelMemberRow = {
  userId: string;
  name: string;
  roleRank: number | null;
  title: string | null;
  tierId: string | null;
  tierName: string | null;
  tierRank: number | null;
};

/**
 * Who can read a channel, grouped as the new look's members lists draw them
 * (web's `MembersPane`, the phone's Members screen, #6979): each reader
 * named as every member surface names them (`memberLabel`), grouped by
 * tier (`groupChannelMembersByTier`), filtered by `query`, and whether
 * there are enough of them to offer the search (`MEMBER_SEARCH_THRESHOLD`).
 * One home, so the two apps can't group or name a reader differently.
 */
export function useChannelMemberGroups(channelId: string, query: string) {
  const members = useChannelMembers(channelId);
  const names = useMemberDisplayNames();
  const { byId } = names;
  const rows = useMemo<ChannelMemberRow[]>(
    () =>
      (members.data ?? []).map((member) => ({
        userId: member.user_id,
        // A member who never set a name still reads the channel.
        name: memberLabel(byId[member.user_id], member.user_id),
        roleRank: member.role_rank,
        title: member.title ?? null,
        tierId: member.tier_id ?? null,
        tierName: member.tier_name ?? null,
        tierRank: member.tier_rank ?? null,
      })),
    [members.data, byId],
  );
  const groups = useMemo(
    () => groupChannelMembersByTier(filterChannelMembers(rows, query), rows),
    [rows, query],
  );
  return {
    members,
    names,
    rows,
    groups,
    // Until the readers are in, by the chapter's size: most channels are
    // everyone's, so the search's place is held for them, and held too while
    // that size isn't known.
    searchable: members.data
      ? rows.length > MEMBER_SEARCH_THRESHOLD
      : names.isPending || Object.keys(byId).length > MEMBER_SEARCH_THRESHOLD,
  };
}
