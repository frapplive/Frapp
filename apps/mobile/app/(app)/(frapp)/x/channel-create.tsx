import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { CreateScreen } from "@/frapp/chat/create-screen";
import { CREATE_KIND_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One plus form over its conversation (#7037):
 * `/x/channel-create?channel=<id>&kind=poll`, pushed over it, which stays
 * mounted under it. Poll so far; Event and Task arrive in 4g3.
 */
export default function NewFrappChannelCreate() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CREATE_KIND_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const kind = firstParam(params[CREATE_KIND_PARAM]);
  if (!channelId || kind !== "poll") {
    return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  }
  return <CreateScreen kind={kind} channelId={channelId} />;
}
