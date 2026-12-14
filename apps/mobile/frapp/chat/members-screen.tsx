import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  canSetChannelBackground,
  canSetChannelDisplayLock,
  channelMemberTitle,
  useChannelMemberGroups,
  useMyPermissions,
  useViewerUserId,
  type ChannelMemberRow,
} from "@repo/hooks";
import { awayWordFor } from "@repo/hooks/presence-status";
import { can, SIDE_PANE_WORDS } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { personPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { size, space } from "../theme";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { ChannelDetails } from "./channel-details";
import { useScreenChannel } from "./screen-channel";

/**
 * Who can read a channel, on the phone (#6979, the phone's half of web's
 * `MembersPane`, R6Chat), pushed over the channel from its title: a group
 * per tier, the chapter's tiers top down, and in each the members by title,
 * then name, each officer's title under their name
 * (`groupChannelMembersByTier`, the rule web's pane and today's member
 * sheet use). Past `MEMBER_SEARCH_THRESHOLD` readers a field filters by
 * name. The words are web's (`SIDE_PANE_WORDS`).
 *
 * The channel's details stand above them (#7038, web's `DetailsPane`), so
 * the screen is titled with the channel and Members is a section of it, as
 * Slack's and Discord's channel screens are on a phone.
 *
 * Presence only fades an away face; it never moves a row, so the list holds
 * still as it arrives. A row opens that member's page (3D3, #7435), as a
 * channel's member list does in Slack and Discord.
 */
export function MembersScreen({ channelId }: { channelId: string }) {
  const { channel } = useScreenChannel(channelId);
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const [query, setQuery] = useState("");
  const { members, names, rows, groups, searchable } = useChannelMemberGroups(
    channelId,
    query,
  );
  const { avatarFor, avatarTintFor } = names;
  const nav = useShellNav();
  const viewerId = useViewerUserId();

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
        <SkeletonRow size="compact" />
        <SkeletonRow size="compact" />
        <SkeletonRow size="compact" width="short" />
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
                    onOpen={() => nav(personPath(row.userId, viewerId))}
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
      header={
        <Header
          lead="back"
          backTo={channel ? `# ${channel.name}` : undefined}
          title={channel ? `# ${channel.name}` : SIDE_PANE_WORDS.members}
        />
      }
    >
      {channel ? (
        <ChannelDetails
          channel={channel}
          canManage={can("channels:manage", permissions)}
          canLockDisplay={canSetChannelDisplayLock(
            channel,
            viewerId,
            permissions,
          )}
          canSetBackground={canSetChannelBackground(channel, permissions)}
        />
      ) : null}
      <SectionHeader
        title={SIDE_PANE_WORDS.members}
        count={members.data ? rows.length : undefined}
      />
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
  onOpen,
}: {
  row: ChannelMemberRow;
  title: string | null;
  src: string | null;
  tint: { fill: string; text: string } | null;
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
      onOpen={onOpen}
    />
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  search: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
});
