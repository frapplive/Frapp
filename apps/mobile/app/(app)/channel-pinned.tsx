import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { PinnedScreen } from "@/frapp/chat/pinned-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { firstParam } from "@/lib/route-params";

/**
 * One conversation's pinned messages (#6993):
 * `/channel-pinned?channel=<id>`, pushed over it, which stays mounted under it.
 */
export default function NewFrappChannelPinned() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  if (!channelId) return <GoneScreen line={CHANNEL_VIEW_WORDS.gone} />;
  return <PinnedScreen channelId={channelId} />;
}
