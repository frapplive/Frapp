import { useCallback } from "react";
import { useLocalSearchParams, useNavigation } from "expo-router";
import {
  CHANNEL_VIEW_WORDS,
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "@repo/validation";
import { ThreadScreen } from "@/frapp/chat/thread-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { CHAT_THREAD_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * One thread (#6979): `/thread?channel=<id>&thread=<first message>`,
 * pushed over its channel, which stays mounted under it. `&message=<id>`
 * opens it at that reply (#8577), and comes off this screen's own route once
 * the jump is over, as the channel's does (`channel.tsx`).
 */
export default function NewFrappThread() {
  const navigation = useNavigation<{
    setParams: (params: Partial<Record<string, string>>) => void;
  }>();
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CHAT_THREAD_PARAM]?: string | string[];
    [CHAT_LINK_MESSAGE_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const rootId = firstParam(params[CHAT_THREAD_PARAM]);
  const messageId = firstParam(params[CHAT_LINK_MESSAGE_PARAM]) ?? null;
  const consumeMessage = useCallback(
    () => navigation.setParams({ [CHAT_LINK_MESSAGE_PARAM]: undefined }),
    [navigation],
  );
  if (!channelId || !rootId)
    return <GoneScreen line={CHANNEL_VIEW_WORDS.gone} />;
  return (
    <ThreadScreen
      channelId={channelId}
      rootId={rootId}
      messageId={messageId}
      onMessageSettled={consumeMessage}
    />
  );
}
