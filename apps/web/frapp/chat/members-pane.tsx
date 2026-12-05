"use client";

import { useMemo, useState } from "react";
import {
  channelMemberTitle,
  filterChannelMembers,
  groupChannelMembersByTier,
  MEMBER_SEARCH_THRESHOLD,
  memberLabel,
  useChannelMembers,
  useMemberDisplayNames,
} from "@repo/hooks";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { awayWordFor } from "@repo/hooks/presence-status";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

type MemberRow = {
  userId: string;
  name: string;
  roleRank: number | null;
  title: string | null;
  tierId: string | null;
  tierName: string | null;
  tierRank: number | null;
};

/**
 * Who can read the conversation (R6Chat): a group per tier, the chapter's
 * tiers top down, and in each the members by title, then name, each
 * officer's title under their name (`groupChannelMembersByTier`, which
 * today's web list and the phone's sheet use). Past
 * `MEMBER_SEARCH_THRESHOLD` readers a field filters by name.
 *
 * Presence only fades an away face; it never moves a row, so the list holds
 * still as it arrives.
 */
export function MembersPane({
  channelId,
  title = SIDE_PANE_WORDS.members,
  onClose,
  back,
}: {
  channelId: string;
  /** What the pane is called: a group conversation's menu calls them People. */
  title?: string;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
}) {
  const members = useChannelMembers(channelId);
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();
  const presence = useChapterPresenceContext();
  const [query, setQuery] = useState("");

  const rows = useMemo<MemberRow[]>(
    () =>
      (members.data ?? []).map((member) => ({
        userId: member.user_id,
        // A member who never set a name still reads the channel, so they're
        // listed as every other member surface names them.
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
  const searchable = rows.length > MEMBER_SEARCH_THRESHOLD;

  return (
    <Pane width={back ? "fill" : "side"} aria-label={title}>
      <PaneHeader
        compact
        title={title}
        meta={members.data ? String(rows.length) : undefined}
        back={back}
        onClose={back ? undefined : onClose}
      />
      {members.isError && !members.data ? (
        <div className="fr:flex fr:flex-1 fr:items-center fr:justify-center fr:px-4">
          <ErrorCard
            title={SIDE_PANE_WORDS.membersFailed}
            error={members.error}
            onRetry={() => void members.refetch()}
          />
        </div>
      ) : !members.data ? (
        <Skeleton
          label={SIDE_PANE_WORDS.membersLoading}
          className="fr:flex-1 fr:px-4 fr:pt-2"
        >
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" width="short" />
        </Skeleton>
      ) : (
        // A block that scrolls around a column that doesn't: a flex column
        // that scrolled would squeeze its search field and groups to fit.
        <div className="fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:px-3.5 fr:pb-4">
          <div className="fr:flex fr:flex-col fr:gap-3">
            {searchable ? (
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={SIDE_PANE_WORDS.searchMembers(rows.length)}
              />
            ) : null}
            {groups.length === 0 ? (
              <EmptyLine>{SIDE_PANE_WORDS.noMemberMatch}</EmptyLine>
            ) : (
              groups.map((group) => (
                <section key={group.key} aria-label={group.label}>
                  <h2 className="fr:m-0 fr:flex fr:items-baseline fr:gap-1.5 fr:px-1 fr:pb-1 fr:text-label fr:font-semibold fr:text-text-muted">
                    {group.label}
                    <span className="fr:font-regular fr:text-text-faint">
                      {group.rows.length}
                    </span>
                  </h2>
                  <ul className="fr:m-0 fr:list-none fr:p-0">
                    {group.rows.map((row) => {
                      const title = channelMemberTitle(row, group.label);
                      const away = awayWordFor(
                        presence.isReady ? presence.statusOf(row.userId) : null,
                      );
                      return (
                        <li
                          key={row.userId}
                          className="fr:flex fr:min-h-row-compact fr:items-center fr:gap-3 fr:px-1 fr:py-1"
                        >
                          <Face
                            name={row.name}
                            src={avatarFor(row.userId)}
                            tint={avatarTintFor(row.userId)}
                            size="medium"
                            away={away}
                          />
                          <div className="fr:min-w-0">
                            <p className="fr:m-0 fr:truncate fr:text-body fr:text-text">
                              {row.name}
                            </p>
                            {title ? (
                              <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
                                {title}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            )}
          </div>
        </div>
      )}
    </Pane>
  );
}
