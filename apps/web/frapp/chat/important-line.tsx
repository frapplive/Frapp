"use client";

import {
  IMPORTANT_STRIP_DISMISS_LABEL,
  importantStripActionLabel,
  importantStripLabel,
  resolveAuthorName,
  type ImportantStrip,
} from "@repo/hooks";
import { MessageNotice } from "@repo/ui/web/message-notice";
import { OverMessages } from "./over-messages";

/**
 * "1 important message" (#4186), as today's chat shows it over a channel's
 * messages (#7590 part 5): the count in the Important row's red, then who
 * sent the oldest unseen one and its first words. A press jumps to it and
 * marks it seen; the X marks every one seen. Both are the server's to
 * decide (`useImportantMessages`), so nothing here counts.
 *
 * It gives way to the jump's own line while a jump is under way.
 */
export function ImportantLine({
  strip,
  hidden,
  nameFor,
  onJump,
}: {
  strip: Pick<ImportantStrip, "total" | "next" | "dismiss">;
  /** Another line holds the top of the messages. */
  hidden: boolean;
  nameFor: (userId: string) => string | null;
  onJump: (messageId: string) => void;
}) {
  const next = strip.next;
  const show = !hidden && strip.total > 0 && next !== null;
  const sender = next ? resolveAuthorName(next, nameFor) : null;
  return (
    <OverMessages>
      {show ? (
        <MessageNotice
          kind="important"
          title={importantStripLabel(strip.total)}
          says={`· ${sender ? `${sender}: ` : ""}${next.excerpt}`}
          goes={{
            label: importantStripActionLabel(strip.total),
            track: "Important message: jump",
            onPress: () => onJump(next.id),
          }}
          dismiss={{
            label: IMPORTANT_STRIP_DISMISS_LABEL,
            onPress: strip.dismiss,
          }}
        />
      ) : null}
    </OverMessages>
  );
}
