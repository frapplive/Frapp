import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  channelMemberTitle,
  conversationTitle,
  useChannelMemberGroups,
  useViewerUserId,
  type ChannelMemberRow,
} from "@repo/hooks";
import { awayWordFor } from "@repo/hooks/presence-status";
import { SIDE_PANE_WORDS, isDirectChannel } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { useOpenMember } from "../directory/member-sheet";
import { size, space } from "@repo/theme/phone";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";
import { useScreenChannel } from "./screen-channel";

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
 * still as it arrives. A row opens that member's profile as a sheet over
 * the list (Paul, 2026-12-17: "NOT ITS OWN SCREEN"; `member-sheet.tsx`), as
 * Discord's member list does, and the card is all of them there is (Paul,
 * 2026-12-17: one card, no full profile).
 * An officer's title wears their top role's colour.
 */
export function MembersScreen({ channelId }: { channelId: string }) {
  const { channel } = useScreenChannel(channelId);
  const [query, setQuery] = useState("");
  const { members, names, rows, groups, searchable } = useChannelMemberGroups(
    channelId,
    query,
  );
  const { avatarFor, avatarTintFor, roleColorFor, byId } = names;
  const viewerId = useViewerUserId();
  const openMember = useOpenMember(viewerId);

  let body;
  if (members.isError && !members.data) {
    body = (
      <View style={styles.inset}>
        <ErrorCard
          title={SIDE_PANE_WORDS.membersFailed}
          error={members.error}
          retrying={members.isFetching}
          onRetry={() => void members.refetch()}
        />
      </View>
    );
  } else if (!members.data) {
    body = (
      <Skeleton label={SIDE_PANE_WORDS.membersLoading}>
        {searchable ? (
          <View style={styles.search}>
            <SkeletonControl />
          </View>
        ) : null}
        {/* The officers, each with their title, over everyone else. */}
        <SkeletonHeading over="section" />
        <Group>
          <SkeletonRow size="base" meta />
          <SkeletonRow size="base" meta width="short" />
          <SkeletonRow size="base" meta />
          <SkeletonRow size="base" meta />
        </Group>
        <SkeletonHeading over="section" />
        <Group>
          <SkeletonRow size="compact" />
          <SkeletonRow size="compact" width="short" />
          <SkeletonRow size="compact" />
          <SkeletonRow size="compact" width="long" />
          <SkeletonRow size="compact" />
          <SkeletonRow size="compact" width="short" />
        </Group>
      </Skeleton>
    );
  } else {
    body = (
      <>
        {searchable ? (
          <View style={styles.search}>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={SIDE_PANE_WORDS.searchMembers(rows.length)}
            />
          </View>
        ) : null}
        {groups.length === 0 ? (
          <EmptyLine line={SIDE_PANE_WORDS.noMemberMatch} />
        ) : (
          groups.map((group) => (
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
          ))
        )}
      </>
    );
  }

  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          backTo={
            channel
              ? isDirectChannel(channel)
                ? conversationTitle(channel, viewerId, byId)
                : `# ${channel.name}`
              : undefined
          }
          title={SIDE_PANE_WORDS.members}
        />
      }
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

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  search: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
});
