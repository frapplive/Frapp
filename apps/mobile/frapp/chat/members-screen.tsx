import { type ReactNode, useState } from "react";
import { View } from "react-native";
import {
  channelMemberTitle,
  ConversationPeopleProvider,
  conversationTitle,
  isCouncilRow,
  isGroupRow,
  type CouncilChannel,
  type OutsideGroupChannel,
  useChannelMemberGroups,
  useMemberDisplayNames,
  useViewerUserId,
  type ChannelMemberRow,
} from "@repo/hooks";
import { awayWordFor } from "@repo/hooks/presence-status";
import { useSharedMemberGroups } from "@repo/hooks/shared-people-groups";
import {
  CONVERSATION_MENU_WORDS,
  isDirectChannel,
  isGroupConversation,
  SIDE_PANE_WORDS,
} from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { useOpenMember, useOpenPerson } from "../directory/use-open-member";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { Sections } from "../ui/sections";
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
 * name. The words are web's (`SIDE_PANE_WORDS`), and a group is titled
 * People, as its menu says.
 *
 * Presence only fades an away face; it never moves a row, so the list holds
 * still as it arrives. A row opens that member's page (`useOpenMember`).
 * An officer's title wears their top role's colour.
 */
export function MembersScreen({ channelId }: { channelId: string }) {
  const { channel } = useScreenChannel(channelId);
  return channel && (isCouncilRow(channel) || isGroupRow(channel)) ? (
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
      title={titleOf(channel)}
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
          <View>
            <SkeletonHeading />
            <Group>
              <SkeletonRow size="base" meta />
              <SkeletonRow size="base" meta width="short" />
              <SkeletonRow size="base" meta />
              <SkeletonRow size="base" meta />
            </Group>
          </View>
          <View>
            <SkeletonHeading />
            <Group>
              <SkeletonRow size="compact" />
              <SkeletonRow size="compact" width="short" />
              <SkeletonRow size="compact" />
              <SkeletonRow size="compact" width="long" />
              <SkeletonRow size="compact" />
              <SkeletonRow size="compact" width="short" />
            </Group>
          </View>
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

/** What the list is called, as the menu that opened it says. */
const titleOf = (channel: ScreenChannel | null) =>
  channel && isGroupConversation(channel)
    ? CONVERSATION_MENU_WORDS.people
    : SIDE_PANE_WORDS.members;

/**
 * Who is in a conversation between chapters: the council's officers, then the
 * chapters' (`sharedPeopleGroups`), or a group's by chapter
 * (`groupPeopleByChapter`), each with their chapter's mark on their face. A
 * row opens their page, or the card of someone at another chapter
 * (`useOpenPerson`).
 */
function SharedMembers({
  channel,
}: {
  channel: CouncilChannel | OutsideGroupChannel;
}) {
  const [query, setQuery] = useState("");
  const { people, count, groups, held, searchable } = useSharedMemberGroups(
    channel,
    query,
  );
  const { avatarTintFor, byId } = useMemberDisplayNames();
  const viewerId = useViewerUserId();
  const openPerson = useOpenPerson(viewerId);
  return (
    <MembersFrame
      title={titleOf(channel)}
      backTo={
        isGroupRow(channel)
          ? conversationTitle(channel, viewerId, byId)
          : `# ${channel.name}`
      }
      read={people}
      count={count}
      search={searchable ? { value: query, onChange: setQuery } : null}
      loading={held.map((rows, heading) => (
        <View key={heading}>
          <SkeletonHeading />
          <Group>
            {Array.from({ length: rows }, (_, row) => (
              <SkeletonRow
                key={row}
                size="base"
                meta
                width={row % 2 ? "short" : "medium"}
              />
            ))}
          </Group>
        </View>
      ))}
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
                  onOpen={openPerson(id)}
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
  title,
  backTo,
  read,
  count,
  search,
  loading,
  children,
}: {
  title: string;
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
  /** Its loading shape: one child for each heading. */
  loading: ReactNode;
  /** The groups the search leaves. */
  children: ReactNode[];
}) {
  let body: ReactNode = <Sections>{children}</Sections>;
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
      <Skeleton label={SIDE_PANE_WORDS.membersLoading}>
        <Sections>{loading}</Sections>
      </Skeleton>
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
      header={<Header title={title} picture="lanyard" />}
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
