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
    // TEMPORARY, for one measuring run of the emulator walk.
    const warm = Math.floor(Date.now() / 200_000) % 2 === 0;
    console.warn(`FRAPP_DIAG chat mounted, warm ${warm}`);
    let last = performance.now();
    const beat = setInterval(() => {
      const now = performance.now();
      if (now - last > 250) {
        console.warn(`FRAPP_DIAG busy ${Math.round(now - last - 50)}`);
      }
      last = now;
    }, 50);
    const idle = requestIdleCallback(() => {
      console.warn("FRAPP_DIAG idle");
      if (!warm) return;
      const from = performance.now();
      void import("../channel").then(() =>
        console.warn(
          `FRAPP_DIAG code ran in ${Math.round(performance.now() - from)}`,
        ),
      );
    });
    return () => {
      clearInterval(beat);
      cancelIdleCallback(idle);
    };
  }, []);
  return <ChatTab />;
}
