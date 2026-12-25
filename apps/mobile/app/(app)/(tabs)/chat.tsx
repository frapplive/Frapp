import { useEffect } from "react";
import { ChatTab } from "@/frapp/shell/chat-tab";

/**
 * Chat, the new Frapp's first tab (#6447). Its channel list is Stage 2's.
 *
 * A route's code is first run when a member opens it, and the channel's is
 * the largest in the app. So it is run here, once the list is drawn and the
 * phone has nothing better to do, or the first channel opened after a launch
 * waits for it (#9184).
 */
export default function NewFrappChat() {
  useEffect(() => {
    const idle = requestIdleCallback(() => void import("../channel"));
    return () => cancelIdleCallback(idle);
  }, []);
  return <ChatTab />;
}
