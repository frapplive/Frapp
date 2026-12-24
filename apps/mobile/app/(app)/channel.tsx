import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useNavigation } from "expo-router";
import {
  CHANNEL_VIEW_WORDS,
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "@repo/validation";
import { ChannelScreen } from "@/frapp/chat/channel-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { LANDING_PARAM, RESUME_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * One channel (#6851): `/channel?channel=<id>`, pushed over Chat, with
 * `&message=<id>` to go to one message as it opens (#6993). The message
 * comes off the route once the jump is over, so coming back doesn't jump
 * again: off this screen's own route (`useNavigation`), never the global
 * router's, which edits whichever screen is in front, and a jump can
 * settle while another is pushed over this one.
 */
export default function NewFrappChannel() {
  // This route's own navigation: its `setParams` names this route.
  const navigation = useNavigation<{
    setParams: (params: Partial<Record<string, string>>) => void;
    addListener: (event: "transitionEnd", heard: () => void) => () => void;
  }>();
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CHAT_LINK_MESSAGE_PARAM]?: string | string[];
    [LANDING_PARAM]?: string | string[];
    [RESUME_PARAM]?: string | string[];
  }>();
  // `landing` opens the launch jump with no slide (`frapp/shell/stack.ts`).
  // Dropped once it is up, so going back slides as from any other channel
  // (#7153). Not as it mounts: an iPhone reads how a screen comes only as it
  // brings it on, and by then this would have told it to slide.
  const landing = params[LANDING_PARAM] !== undefined;
  useEffect(() => {
    if (!landing) return;
    return navigation.addListener("transitionEnd", () =>
      navigation.setParams({ [LANDING_PARAM]: undefined }),
    );
  }, [landing, navigation]);
  // `resume` brings the conversation back where the member left it: the
  // swipe left on the Chat list (#7155, `frapp/chat/swipe-to-last.tsx`;
  // the place is `useThreadPlace` in `lib/chat/swipe-to-last.ts`). Kept
  // from the first render, since the timeline that reads it may mount only
  // once the messages are in, and then dropped like `landing`.
  const [resume] = useState(() => params[RESUME_PARAM] !== undefined);
  const resumeOnRoute = params[RESUME_PARAM] !== undefined;
  useEffect(() => {
    if (resumeOnRoute) navigation.setParams({ [RESUME_PARAM]: undefined });
  }, [resumeOnRoute, navigation]);
  const channelId = firstParam(params[CHAT_LINK_CHANNEL_PARAM]);
  const messageId = firstParam(params[CHAT_LINK_MESSAGE_PARAM]) ?? null;
  const consumeMessage = useCallback(
    () => navigation.setParams({ [CHAT_LINK_MESSAGE_PARAM]: undefined }),
    [navigation],
  );
  if (!channelId) return <GoneScreen line={CHANNEL_VIEW_WORDS.gone} />;
  return (
    <ChannelScreen
      channelId={channelId}
      messageId={messageId}
      onMessageSettled={consumeMessage}
      resume={resume}
    />
  );
}
