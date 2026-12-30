import { SIDE_PANE_WORDS, can, isBetweenChapters } from "@repo/validation";
import {
  canSetChannelBackground,
  canSetChannelDisplayLock,
  useChannelMembers,
  useMyPermissions,
  useViewerUserId,
} from "@repo/hooks";
import { membersPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { Symbol } from "@repo/ui/phone/symbol";
import { ChannelDetails } from "./channel-details";
import { MembersScreen } from "./members-screen";
import { ChannelMissing, useScreenChannel } from "./screen-channel";

/**
 * A channel's details on the phone, its own screen (#7899 row 15),
 * `/channel-details?channel=<id>`: pushed from the channel's title, its
 * row's long press and Settings › Chat › Channels, as web opens its Details
 * pane from the same places. Titled with the channel; its members are a row
 * that opens them (`membersPath`), where web's pane shows a strip of faces
 * and See all. One between chapters has nothing here a chapter could change,
 * so its members are all of it.
 */
export function ChannelDetailsScreen({ channelId }: { channelId: string }) {
  const found = useScreenChannel(channelId);
  return found.channel && isBetweenChapters(found.channel) ? (
    <MembersScreen channelId={channelId} />
  ) : (
    <Details channelId={channelId} {...found} />
  );
}

function Details({
  channelId,
  channel,
  channels,
}: { channelId: string } & ReturnType<typeof useScreenChannel>) {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const viewerId = useViewerUserId();
  const members = useChannelMembers(channelId);
  const nav = useShellNav();
  const title = channel ? `# ${channel.name}` : SIDE_PANE_WORDS.details;
  return (
    <Screen refreshable header={<Header title={title} />}>
      {channel ? (
        <>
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
          <Group>
            <Row
              size="base"
              lead={
                <Symbol name="people" size="small" tint={color.textMuted} />
              }
              title={SIDE_PANE_WORDS.members}
              meta={members.data ? String(members.data.length) : undefined}
              trailing={<RowArrow />}
              onOpen={() => nav(membersPath(channelId))}
            />
          </Group>
        </>
      ) : (
        <ChannelMissing channels={channels} />
      )}
    </Screen>
  );
}
