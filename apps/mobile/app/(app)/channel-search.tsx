import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { SearchScreen } from "@/frapp/chat/search-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { firstParam } from "@/lib/route-params";

/**
 * A search inside one conversation (#6993):
 * `/channel-search?channel=<id>`, pushed over it, which stays mounted under it.
 */
export default function NewFrappChannelSearch() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  if (!channelId) return <GoneScreen line={CHANNEL_VIEW_WORDS.gone} />;
  return <SearchScreen channelId={channelId} />;
}
