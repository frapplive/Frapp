import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { ThreadScreen } from "@/frapp/chat/thread-screen";
import { CHAT_THREAD_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One thread (#6979): `/x/thread?channel=<id>&thread=<first message>`,
 * pushed over its channel, which stays mounted under it.
 */
export default function NewFrappThread() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CHAT_THREAD_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const rootId = firstParam(params[CHAT_THREAD_PARAM]);
  if (!channelId || !rootId)
    return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  return <ThreadScreen channelId={channelId} rootId={rootId} />;
}
