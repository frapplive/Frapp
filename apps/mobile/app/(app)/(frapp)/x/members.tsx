import { useLocalSearchParams } from "expo-router";
import { CHANNEL_VIEW_WORDS, CHAT_LINK_CHANNEL_PARAM } from "@repo/validation";
import { MembersScreen } from "@/frapp/chat/members-screen";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/** One channel's members (#6979): `/x/members?channel=<id>`, pushed over it. */
export default function NewFrappMembers() {
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
  }>();
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  if (!channelId) return <EmptyLine line={CHANNEL_VIEW_WORDS.gone} />;
  return <MembersScreen channelId={channelId} />;
}
