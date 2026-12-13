import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { FormScreen } from "@/frapp/chat/form-screen";
import { FORM_MESSAGE_PARAM, FORM_VIEW_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * A form a chat card opened (#7590): `/x/form?channel=<id>&message=<card>`,
 * pushed over its conversation, which stays mounted under it; with
 * `&view=responses`, its creator's Responses (`formPath`).
 */
export default function NewFrappForm() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [FORM_MESSAGE_PARAM]?: string | string[];
    [FORM_VIEW_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const messageId = firstParam(params[FORM_MESSAGE_PARAM]);
  if (!channelId || !messageId) {
    return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  }
  return (
    <FormScreen
      channelId={channelId}
      messageId={messageId}
      view={
        firstParam(params[FORM_VIEW_PARAM]) === "responses"
          ? "responses"
          : "fill"
      }
    />
  );
}
