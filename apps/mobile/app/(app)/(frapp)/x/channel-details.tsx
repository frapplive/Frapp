import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { ChannelDetailsScreen } from "@/frapp/chat/channel-details-screen";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One channel's details (#7899): `/x/channel-details?channel=<id>`, pushed
 * over it (`channelDetailsPath`).
 */
export default function NewFrappChannelDetails() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  if (!channelId) return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  return <ChannelDetailsScreen channelId={channelId} />;
}
