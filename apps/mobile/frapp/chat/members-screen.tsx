import { type ReactNode, useState } from "react";
import { View } from "react-native";
import {
  channelMemberTitle,
  ConversationPeopleProvider,
  conversationTitle,
  isCouncilRow,
  type CouncilChannel,
  useChannelMemberGroups,
  useMemberDisplayNames,
  useViewerUserId,
  type ChannelMemberRow,
} from "@repo/hooks";
import { awayWordFor } from "@repo/hooks/presence-status";
import { usePageOf } from "@repo/hooks/use-page-of";
import { useSharedMemberGroups } from "@repo/hooks/shared-people-groups";
import { SIDE_PANE_WORDS, isDirectChannel } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { useOpenMember } from "../directory/use-open-member";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
} from "@repo/ui/phone/skeleton";
import { type ScreenChannel, useScreenChannel } from "./screen-channel";

/**
 * Who can read a channel, on the phone (#6979, the phone's half of web's
 * `MembersPane`, R6Chat), pushed over a channel's details from their
 * Members row (#7899), as web's Details opens Members in its place, or
 * over a group conversation from its ⋯ menu's People; its way back names
 * the conversation as Messages does (`conversationTitle`): a group
 * per tier, the chapter's tiers top down, and in each the members by title,
 * then name, each officer's title under their name
 * (`groupChannelMembersByTier`, the rule web's pane and today's member
 * sheet use). Past `MEMBER_SEARCH_THRESHOLD` readers a field filters by
 * name. The words are web's (`SIDE_PANE_WORDS`).
 *
 * Presence only fades an away face; it never moves a row, so the list holds
 * still as it arrives. A row opens that member's page (`useOpenMember`).
 * An officer's title wears their top role's colour.
 */
export function MembersScreen({ channelId }: { channelId: string }) {
  const { channel } = useScreenChannel(channelId);
  return channel && isCouncilRow(channel) ? (
    <ConversationPeopleProvider channel={channel}>
      <SharedMembers channel={channel} />
    </ConversationPeopleProvider>
  ) : (
    <ChannelReaders channelId={channelId} channel={channel} />
  );
}

function ChannelReaders({
  channelId,
  channel,
}: {
  channelId: string;
  channel: ScreenChannel | null;
}) {
  const [query, setQuery] = useState("");
  const { members, names, rows, groups, searchable } = useChannelMemberGroups(
    channelId,
    query,
  );
  const { avatarFor, avatarTintFor, roleColorFor, byId } = names;
  const viewerId = useViewerUserId();
  const openMember = useOpenMember(viewerId);
  return (
    <MembersFrame
      backTo={
        channel
          ? isDirectChannel(channel)
            ? conversationTitle(channel, viewerId, byId)
            : `# ${channel.name}`
          : undefined
      }
      read={members}
      count={rows.length}
      search={searchable ? { value: query, onChange: setQuery } : null}
      loading={
        <>
          {/* The officers, each with their title, over everyone else. */}
          <SkeletonHeading />
          <Group>
            <SkeletonRow size="base" meta />
            <SkeletonRow size="base" meta width="short" />
            <SkeletonRow size="base" meta />
            <SkeletonRow size="base" meta />
          </Group>
          <SkeletonHeading />
          <Group>
            <SkeletonRow size="compact" />
            <SkeletonRow size="compact" width="short" />
            <SkeletonRow size="compact" />
            <SkeletonRow size="compact" width="long" />
            <SkeletonRow size="compact" />
            <SkeletonRow size="compact" width="short" />
          </Group>
        </>
      }
    >
      {groups.map((group) => (
        <View key={group.key}>
          <SectionHeader title={group.label} count={group.rows.length} />
          <Group>
            {group.rows.map((row) => (
              <MemberLine
                key={row.userId}
                row={row}
                title={channelMemberTitle(row, group.label)}
                src={avatarFor(row.userId)}
                tint={avatarTintFor(row.userId)}
                paint={roleColorFor(row.userId)}
                onOpen={() => openMember(row.userId)}
              />
            ))}
          </Group>
        </View>
      ))}
    </MembersFrame>
  );
}

/**
 * Who is in a conversation between chapters: the council's officers, then the
 * chapters' (`sharedPeopleGroups`), each with their chapter's mark on their
 * face. Only someone from the viewer's own chapter has a page to open.
 */
function SharedMembers({ channel }: { channel: CouncilChannel }) {
  const [query, setQuery] = useState("");
  const { people, count, groups, searchable } = useSharedMemberGroups(
    channel,
    query,
  );
  const { avatarTintFor } = useMemberDisplayNames();
  const pageOf = usePageOf();
  const openMember = useOpenMember(useViewerUserId());
  return (
    <MembersFrame
      backTo={`# ${channel.name}`}
      read={people}
      count={count}
      search={searchable ? { value: query, onChange: setQuery } : null}
      loading={
        <>
          <SkeletonHeading />
          <Group>
            <SkeletonRow size="base" meta />
            <SkeletonRow size="base" meta width="short" />
          </Group>
          <SkeletonHeading />
          <Group>
            <SkeletonRow size="base" meta />
            <SkeletonRow size="base" meta width="short" />
            <SkeletonRow size="base" meta />
            <SkeletonRow size="base" meta width="long" />
            <SkeletonRow size="base" meta />
          </Group>
        </>
      }
    >
      {groups.map((group) => (
        <View key={group.key}>
          <SectionHeader title={group.label} count={group.rows.length} />
          <Group>
            {group.rows.map(
              ({ user_id: id, name, avatar_url, chapter, line }) => (
                <Row
                  key={id}
                  size="base"
                  lead={
                    <Face
                      name={name}
                      src={avatar_url}
                      tint={avatarTintFor(id)}
                      size="medium"
                      chapter={chapter}
                    />
                  }
                  title={name}
                  meta={line ?? undefined}
                  onOpen={
                    pageOf(id)?.kind === "member"
                      ? () => openMember(id)
                      : undefined
                  }
                />
              ),
            )}
          </Group>
        </View>
      ))}
    </MembersFrame>
  );
}

/** The screen around either list: its search, and how it loads and fails. */
function MembersFrame({
  backTo,
  read,
  count,
  search,
  loading,
  children,
}: {
  backTo: string | undefined;
  read: {
    data: unknown;
    isError: boolean;
    isFetching: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  /** How many the search looks through. */
  count: number;
  search: { value: string; onChange: (query: string) => void } | null;
  loading: ReactNode;
  /** The groups the search leaves. */
  children: ReactNode[];
}) {
  let body: ReactNode = children;
  if (read.isError && !read.data) {
    body = (
      <ErrorCard
        title={SIDE_PANE_WORDS.membersFailed}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else if (!read.data) {
    body = (
      <Skeleton label={SIDE_PANE_WORDS.membersLoading}>{loading}</Skeleton>
    );
  } else if (children.length === 0) {
    body = <EmptyLine line={SIDE_PANE_WORDS.noMemberMatch} />;
  }
  return (
    <Screen
      bar={{
        backTo,
        search:
          search && read.data
            ? { ...search, placeholder: SIDE_PANE_WORDS.searchMembers(count) }
            : null,
      }}
      refreshable
      header={<Header title={SIDE_PANE_WORDS.members} picture="lanyard" />}
    >
      {body}
    </Screen>
  );
}

/**
 * One reader: their face, faded while they're away, their name, and an
 * officer's title under it. Reads its own presence, so one member's change
 * redraws only their row.
 */
function MemberLine({
  row,
  title,
  src,
  tint,
  paint,
  onOpen,
}: {
  row: ChannelMemberRow;
  title: string | null;
  src: string | null;
  tint: { fill: string; text: string } | null;
  /** Their top role's colour, which their title wears. */
  paint: string | null;
  onOpen: () => void;
}) {
  const { status } = usePresenceOf(row.userId);
  return (
    <Row
      size={title ? "base" : "compact"}
      lead={
        <Face
          name={row.name}
          src={src}
          tint={tint}
          size="medium"
          away={awayWordFor(status)}
        />
      }
      title={row.name}
      meta={title ?? undefined}
      metaTint={title ? paint : null}
      onOpen={onOpen}
    />
  );
}
