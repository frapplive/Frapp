import { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useNavigation } from "expo-router";
import {
  CHANNEL_VIEW_WORDS,
  CHAT_LINK_CHANNEL_PARAM,
  CHAT_LINK_MESSAGE_PARAM,
} from "@repo/validation";
import { ChannelScreen } from "@/frapp/chat/channel-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { RESUME_PARAM, STILL_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * One channel (#6851): `/channel?channel=<id>`, pushed over Chat, with
 * `&message=<id>` to go to one message as it opens (#6993). The message
 * comes off the route once the jump is over, so coming back doesn't jump
 * again: off this screen's own route (`useNavigation`), never the global
 * router's, which edits whichever screen is in front, and a jump can
 * settle while another is pushed over this one.
 */
console.warn("FRAPP_DIAG channel code ran");
export default function NewFrappChannel() {
  const [drawn] = useState(() => performance.now());
  useEffect(() => {
    console.warn(
      `FRAPP_DIAG channel first commit after ${Math.round(performance.now() - drawn)}`,
    );
    requestAnimationFrame(() =>
      console.warn(
        `FRAPP_DIAG channel frame after ${Math.round(performance.now() - drawn)}`,
      ),
    );
  }, [drawn]);
  // This route's own navigation: its `setParams` names this route.
  const navigation = useNavigation<{
    setParams: (params: Partial<Record<string, string>>) => void;
    addListener: (event: "transitionEnd", heard: () => void) => () => void;
  }>();
  const params = useLocalSearchParams<{
    [CHAT_LINK_CHANNEL_PARAM]?: string | string[];
    [CHAT_LINK_MESSAGE_PARAM]?: string | string[];
    [RESUME_PARAM]?: string | string[];
    [STILL_PARAM]?: string | string[];
  }>();
  // `still` opens it with no slide (`frapp/shell/stack.ts`). Dropped once it
  // is up, so going back is as from any other channel. Not as it mounts: an
  // iPhone reads how a screen comes only as it brings it on, and by then this
  // would have told it to slide.
  const still = params[STILL_PARAM] !== undefined;
  useEffect(() => {
    if (!still) return;
    return navigation.addListener("transitionEnd", () =>
      navigation.setParams({ [STILL_PARAM]: undefined }),
    );
  }, [still, navigation]);
  // `resume` brings the conversation back where the member left it: the
  // swipe left on the Chat list (#7155, `frapp/chat/swipe-to-last.tsx`;
  // the place is `useThreadPlace` in `lib/chat/swipe-to-last.ts`). Kept
  // from the first render, since the timeline that reads it may mount only
  // once the messages are in, and then dropped like `still`.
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
