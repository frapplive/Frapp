import { resolveAuthorName } from "@repo/hooks/display-names";
import {
  IMPORTANT_STRIP_DISMISS_LABEL,
  importantStripActionLabel,
  importantStripLabel,
  type ImportantStrip,
} from "@repo/hooks/use-important-messages";
import { MessageNotice } from "@repo/ui/phone/message-notice";
import { OverMessages } from "./over-messages";

/**
 * "1 important message" (#4186, #7871), web's `ImportantLine` on the phone:
 * the count in the Important row's red, then who sent the oldest unseen one
 * and its first words. A tap jumps to it and marks it seen; the x marks
 * every one seen. Both are the server's to decide (`useImportantMessages`),
 * so nothing here counts.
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
  const next = hidden || strip.total === 0 ? null : strip.next;
  if (!next) return null;
  const title = importantStripLabel(strip.total);
  const sender = resolveAuthorName(next, nameFor);
  return (
    <OverMessages said={title}>
      <MessageNotice
        kind="important"
        title={title}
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
    </OverMessages>
  );
}
