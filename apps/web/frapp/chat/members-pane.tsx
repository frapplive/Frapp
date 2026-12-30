"use client";

import { useState, type ReactNode } from "react";
import {
  channelMemberTitle,
  useChannelMemberGroups,
  useMemberDisplayNames,
} from "@repo/hooks";
import {
  isGroupRow,
  type CouncilChannel,
  type OutsideGroupChannel,
} from "@repo/hooks/shared-conversations";
import { usePageOf } from "@repo/hooks/use-page-of";
import { useSharedMemberGroups } from "@repo/hooks/shared-people-groups";
import { CONVERSATION_MENU_WORDS, SIDE_PANE_WORDS } from "@repo/validation";
import { awayWordOf } from "@repo/hooks/presence-status";
import { useChapterPresenceContext } from "@/lib/providers/chapter-presence-provider";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Pane, paneEdgeClass } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SectionHeader } from "@repo/ui/web/section-header";
import { MEMBER_ROW_CLASS, MembersSkeleton } from "./members-skeleton";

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

  return (
    <MembersFrame
      title={title}
      read={members}
      count={rows.length}
      searchable={searchable}
      query={query}
      onQuery={setQuery}
      onClose={onClose}
      back={back}
    >
      {groups.map((group) => (
        <MemberGroup
          key={group.key}
          label={group.label}
          rows={group.rows.map((row) => ({
            id: row.userId,
            name: row.name,
            face: (
              <Face
                name={row.name}
                src={avatarFor(row.userId)}
                tint={avatarTintFor(row.userId)}
                size="medium"
                away={awayWordOf(presence, row.userId)}
              />
            ),
            line: channelMemberTitle(row, group.label),
            paint: roleColorFor(row.userId),
          }))}
          onOpen={onOpenMember}
          openId={openId}
        />
      ))}
    </MembersFrame>
  );
}

/**
 * Who is in a conversation between chapters: the council's officers with their
 * titles, then the chapters' with their chapters; in a group, everyone by
 * their chapter. Its letters are on each face, and a row opens their card where
 * there is one.
 */
export function SharedMembersPane({
  channel,
  onClose,
  back,
  onOpenMember,
  openId = null,
}: {
  channel: CouncilChannel | OutsideGroupChannel;
} & Omit<Parameters<typeof MembersPane>[0], "channelId" | "title">) {
  const [query, setQuery] = useState("");
  const { people, count, groups, held, searchable } = useSharedMemberGroups(
    channel,
    query,
  );
  const { avatarTintFor } = useMemberDisplayNames();
  const pageOf = usePageOf();
  return (
    <MembersFrame
      title={
        isGroupRow(channel)
          ? CONVERSATION_MENU_WORDS.people
          : SIDE_PANE_WORDS.members
      }
      read={people}
      held={held}
      count={count}
      searchable={searchable}
      query={query}
      onQuery={setQuery}
      onClose={onClose}
      back={back}
    >
      {groups.map((group) => (
        <MemberGroup
          key={group.key}
          label={group.label}
          rows={group.rows.map((row) => ({
            id: row.user_id,
            name: row.name,
            face: (
              <Face
                name={row.name}
                src={row.avatar_url}
                tint={avatarTintFor(row.user_id)}
                size="medium"
                chapter={row.chapter}
              />
            ),
            line: row.line,
            opens: pageOf(row.user_id) !== null,
          }))}
          onOpen={onOpenMember}
          openId={openId}
        />
      ))}
    </MembersFrame>
  );
}

/** The pane around either list: its count, its search, loading and failed. */
function MembersFrame({
  title,
  read,
  held,
  count,
  searchable,
  query,
  onQuery,
  onClose,
  back,
  children,
}: {
  title: string;
  read: {
    data: unknown;
    isError: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  /** How many rows to hold under each heading, where that is known. */
  held?: readonly number[];
  count: number;
  searchable: boolean;
  query: string;
  onQuery: (query: string) => void;
  onClose: () => void;
  back?: { to: string; onBack: () => void };
  /** The groups the search leaves. */
  children: ReactNode[];
}) {
  // The pane's one edge: its own in a side pane, `panePad` when it fills (#6769).
  const edgeClass = paneEdgeClass(back ? "fill" : "side");
  return (
    <Pane width={back ? "fill" : "side"} aria-label={title}>
      <PaneHeader
        compact
        title={title}
        meta={read.data ? String(count) : undefined}
        back={back}
        onClose={back ? undefined : onClose}
      />
      {read.isError && !read.data ? (
        <div
          className={cn(
            "fr:flex fr:flex-1 fr:items-center fr:justify-center",
            edgeClass,
          )}
        >
          <ErrorCard
            title={SIDE_PANE_WORDS.membersFailed}
            error={read.error}
            onRetry={() => void read.refetch()}
          />
        </div>
      ) : !read.data ? (
        <MembersSkeleton
          searchable={searchable}
          held={held}
          className={edgeClass}
        />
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
                onChange={onQuery}
                placeholder={SIDE_PANE_WORDS.searchMembers(count)}
              />
            ) : null}
            {children.length === 0 ? (
              <EmptyLine line={SIDE_PANE_WORDS.noMemberMatch} />
            ) : (
              children
            )}
          </div>
        </div>
      )}
    </Pane>
  );
}

type MemberRow = {
  id: string;
  name: string;
  face: ReactNode;
  /** Under the name, in `paint` where it has one. */
  line: string | null;
  paint?: string | null;
  /** Their card opens; left out, it does. */
  opens?: boolean;
};

/** One group of the list: its heading and count, and a row for each person. */
function MemberGroup({
  label,
  rows,
  onOpen,
  openId,
}: {
  label: string;
  rows: MemberRow[];
  onOpen?: (userId: string, anchor: HTMLElement) => void;
  openId: string | null;
}) {
  return (
    <section aria-label={label}>
      <SectionHeader title={label} count={rows.length} />
      <ul className="fr:-mx-2 fr:my-0 fr:list-none fr:p-0">
        {rows.map(({ id, name, face, line, paint, opens = true }) => {
          const words = (
            <div className="fr:min-w-0">
              <p className="fr:m-0 fr:truncate fr:text-body fr:text-text">
                <EmojiText text={name} />
              </p>
              {line ? (
                <p
                  className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted"
                  style={paint ? { color: paint } : undefined}
                >
                  {line}
                </p>
              ) : null}
            </div>
          );
          return (
            <li key={id}>
              {onOpen && opens ? (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={openId === id}
                  onClick={(event) => onOpen(id, event.currentTarget)}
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
  );
}
