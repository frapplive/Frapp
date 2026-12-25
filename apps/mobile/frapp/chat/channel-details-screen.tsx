import { SIDE_PANE_WORDS, can } from "@repo/validation";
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
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Symbol } from "../ui/symbol";
import { ChannelDetails } from "./channel-details";
import { ChannelMissing, useScreenChannel } from "./screen-channel";

/**
 * A channel's details on the phone, its own screen (#7899 row 15),
 * `/channel-details?channel=<id>`: pushed from the channel's title, its
 * row's long press and Settings › Chat › Channels, as web opens its Details
 * pane from the same places. Titled with the channel; its members are a row
 * that opens them (`membersPath`), where web's pane shows a strip of faces
 * and See all.
 */
export function ChannelDetailsScreen({ channelId }: { channelId: string }) {
  const { channel, channels } = useScreenChannel(channelId);
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const viewerId = useViewerUserId();
  const members = useChannelMembers(channelId);
  const nav = useShellNav();
  const title = channel ? `# ${channel.name}` : SIDE_PANE_WORDS.details;
  return (
    <Screen refreshable header={<Header lead="back" title={title} />}>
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
              trailing={
                <Symbol name="open" size="small" tint={color.textFaint} />
              }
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
