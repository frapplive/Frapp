"use client";

import { useState } from "react";
import { channelMemberTitle, useChannelMemberGroups } from "@repo/hooks";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { awayWordOf } from "@repo/hooks/presence-status";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * Who can read the conversation (R6Chat): a group per tier, the chapter's
 * tiers top down, and in each the members by title, then name, each
 * officer's title under their name (`groupChannelMembersByTier`, which
 * today's web list and the phone's sheet use). Past
 * `MEMBER_SEARCH_THRESHOLD` readers a field filters by name.
 *
 * Presence only fades an away face; it never moves a row, so the list holds
 * still as it arrives.
 *
 * Each title wears the colour of the role that paints the member's name in
 * the conversation (`roleColorFor`), and a row opens the member's card to
 * the list's left (`MemberPopout`; Paul, 2026-12-17).
 */
export function MembersPane({
  channelId,
  title = SIDE_PANE_WORDS.members,
  onClose,
  back,
  onOpenMember,
  openId = null,
}: {
  channelId: string;
  /** What the pane is called: a group conversation's menu calls them People. */
  title?: string;
  onClose: () => void;
  /** In a narrow window, back to the conversation. */
  back?: { to: string; onBack: () => void };
  /** A row's press: their card, floating from the row. */
  onOpenMember?: (userId: string, anchor: HTMLElement) => void;
  /** Whose card is open from this list, so their row stays lit. */
  openId?: string | null;
}) {
  const presence = useChapterPresenceContext();
  const [query, setQuery] = useState("");
  const { members, names, rows, groups, searchable } = useChannelMemberGroups(
    channelId,
    query,
  );
  const { avatarFor, avatarTintFor, roleColorFor } = names;

  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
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
        <div
          className={cn(
            "fr:flex fr:flex-1 fr:items-center fr:justify-center",
            edgeClass,
          )}
        >
          <ErrorCard
            title={SIDE_PANE_WORDS.membersFailed}
            error={members.error}
            onRetry={() => void members.refetch()}
          />
        </div>
      ) : !members.data ? (
        <Skeleton
          label={SIDE_PANE_WORDS.membersLoading}
          className={cn("fr:flex-1 fr:pt-2", edgeClass)}
        >
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" />
          <SkeletonRow lead="person" width="short" />
        </Skeleton>
      ) : (
        // A block that scrolls around a column that doesn't: a flex column
        // that scrolled would squeeze its search field and groups to fit.
        <div
          data-scroll-gutter
          className={cn(
            "fr:min-h-0 fr:flex-1 fr:overflow-y-auto fr:pb-4",
            edgeClass,
          )}
        >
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
                  <h2 className="fr:m-0 fr:flex fr:items-baseline fr:gap-1.5 fr:pb-1 fr:text-label fr:font-semibold fr:text-text-muted">
                    {group.label}
                    <span className="fr:font-regular fr:text-text-faint">
                      {group.rows.length}
                    </span>
                  </h2>
                  <ul className="fr:-mx-2 fr:my-0 fr:list-none fr:p-0">
                    {group.rows.map((row) => {
                      const title = channelMemberTitle(row, group.label);
                      const away = awayWordOf(presence, row.userId);
                      const paint = roleColorFor(row.userId);
                      const face = (
                        <Face
                          name={row.name}
                          src={avatarFor(row.userId)}
                          tint={avatarTintFor(row.userId)}
                          size="medium"
                          away={away}
                        />
                      );
                      const words = (
                        <div className="fr:min-w-0">
                          <p className="fr:m-0 fr:truncate fr:text-body fr:text-text">
                            <EmojiText text={row.name} />
                          </p>
                          {title ? (
                            <p
                              className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted"
                              style={paint ? { color: paint } : undefined}
                            >
                              {title}
                            </p>
                          ) : null}
                        </div>
                      );
                      return (
                        <li key={row.userId}>
                          {onOpenMember ? (
                            <button
                              type="button"
                              aria-haspopup="dialog"
                              aria-expanded={openId === row.userId}
                              onClick={(event) =>
                                onOpenMember(row.userId, event.currentTarget)
                              }
                              className={cn(
                                MEMBER_ROW_CLASS,
                                "fr:w-full fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:text-left fr:font-sans fr:hover:bg-fill-hover fr:aria-expanded:bg-fill-active",
                                FOCUS_CLASS,
                              )}
                            >
                              {face}
                              {words}
                            </button>
                          ) : (
                            <div className={MEMBER_ROW_CLASS}>
                              {face}
                              {words}
                            </div>
                          )}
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

/** A member's row: their face, then their name over their title. */
const MEMBER_ROW_CLASS =
  "fr:flex fr:min-h-row-compact fr:items-center fr:gap-3 fr:px-2 fr:py-1";
