import { useLocalSearchParams } from "expo-router";
import { RESOURCES_WORDS } from "@repo/hooks";
import {
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "@repo/validation";
import { ChatFileScreen } from "@/frapp/chat/chat-file-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { CHAT_FILE_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * A message's PDF: `/chat-file?channel=<id>&message=<id>&file=<id>`, pushed
 * over its conversation, which stays mounted under it.
 */
export default function NewFrappChatFile() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CHAT_LINK_MESSAGE_PARAM]?: string | string[];
    [CHAT_FILE_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const messageId = firstParam(params[CHAT_LINK_MESSAGE_PARAM]);
  const fileId = firstParam(params[CHAT_FILE_PARAM]);
  if (!channelId || !messageId || !fileId) {
    return <GoneScreen line={RESOURCES_WORDS.noSuchFile} />;
  }
  return (
    <ChatFileScreen
      key={fileId}
      channelId={channelId}
      messageId={messageId}
      fileId={fileId}
    />
  );
}
