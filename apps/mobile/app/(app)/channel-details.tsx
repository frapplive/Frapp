import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { ChannelDetailsScreen } from "@/frapp/chat/channel-details-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { firstParam } from "@/lib/route-params";

/**
 * One channel's details (#7899): `/channel-details?channel=<id>`, pushed
 * over it (`channelDetailsPath`).
 */
export default function NewFrappChannelDetails() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  if (!channelId) return <GoneScreen line={CHANNEL_VIEW_WORDS.gone} />;
  return <ChannelDetailsScreen channelId={channelId} />;
}
