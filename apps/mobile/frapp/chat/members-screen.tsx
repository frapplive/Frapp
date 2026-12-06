import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  channelMemberTitle,
  filterChannelMembers,
  groupChannelMembersByTier,
  MEMBER_SEARCH_THRESHOLD,
  memberLabel,
  useChannelMembers,
  useMemberDisplayNames,
} from "@repo/hooks";
import { awayWordFor } from "@repo/hooks/presence-status";
import { SIDE_PANE_WORDS } from "@repo/validation";
import { usePresenceOf } from "@/lib/presence/presence-store";
import { size, space } from "../theme";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { useScreenChannel } from "./screen-channel";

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
 * Who can read a channel, on the phone (#6979, the phone's half of web's
 * `MembersPane`, R6Chat), pushed over the channel from its title: a group
 * per tier, the chapter's tiers top down, and in each the members by title,
 * then name, each officer's title under their name
 * (`groupChannelMembersByTier`, the rule web's pane and today's member
 * sheet use). Past `MEMBER_SEARCH_THRESHOLD` readers a field filters by
 * name. The words are web's (`SIDE_PANE_WORDS`).
 *
 * Presence only fades an away face; it never moves a row, so the list holds
 * still as it arrives.
 */
export function MembersScreen({ channelId }: { channelId: string }) {
  const { channel } = useScreenChannel(channelId);
  const members = useChannelMembers(channelId);
  const { byId, avatarFor, avatarTintFor } = useMemberDisplayNames();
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
}: {
  row: MemberRow;
  title: string | null;
  src: string | null;
  tint: { fill: string; text: string } | null;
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
    />
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  search: { paddingHorizontal: size.screenInset, paddingBottom: space[2] },
});
