"use client";

import type { JumpNotice } from "@repo/hooks/message-jump";
import { MessageNotice } from "@repo/ui/web/message-notice";
import { CONTROL_WORDS } from "@repo/validation";
import { OverMessages } from "./over-messages";

/**
 * What a jump that hasn't landed says: that it is looking, or why it couldn't
 * get there, with a way to stop.
 */
export function JumpLine({
  notice,
  onDismiss,
}: {
  notice: JumpNotice | null;
  onDismiss: () => void;
}) {
  return (
    <OverMessages role="status">
      {notice ? (
        <MessageNotice
          says={notice.line}
          dismiss={{ label: CONTROL_WORDS.dismiss, onPress: onDismiss }}
        />
      ) : null}
    </OverMessages>
  );
}
