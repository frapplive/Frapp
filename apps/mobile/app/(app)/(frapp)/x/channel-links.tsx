import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { LinksScreen } from "@/frapp/chat/your-lists-screens";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One channel's Links (#7871): `/x/channel-links?channel=<id>`, pushed over
 * its details.
 */
export default function NewFrappChannelLinks() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  if (!channelId) return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  return <LinksScreen channelId={channelId} />;
}
