import Svg, { Path } from "react-native-svg";
import {
  CONVERSATION_READ_STATUS_LABEL,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import { color, size } from "../theme";
import { useAccent } from "../ui/provider";

/**
 * The marks web's read check draws (Lucide's `check` and `check-check`,
 * on a 24 grid). Feather, the phone's symbol set, has no double check, so
 * the phone draws web's own lines and the two apps show one mark.
 */
const CHECK_PATHS: Record<ConversationReadStatus, readonly string[]> = {
  sent: ["M20 6 9 17l-5-5"],
  read: ["M18 6 7 17l-5-5", "m22 10-7.5 7.5L13 16"],
};

/**
 * Whether your last direct message was read (#5519, R6DMs), on a row of
 * Messages: one check sent, two in the chapter's colour read. The server
 * says which, and honours each member's Read receipts switch
 * (`conversationReadStatus`). It is web's `ReadCheck`.
 */
export function ReadCheck({ status }: { status: ConversationReadStatus }) {
  const accent = useAccent();
  const tint = status === "read" ? accent.text : color.textFaint;
  return (
    <Svg
      testID={`read-check-${status}`}
      width={size.iconSmall}
      height={size.iconSmall}
      viewBox="0 0 24 24"
      fill="none"
      accessible
      accessibilityRole="image"
      accessibilityLabel={CONVERSATION_READ_STATUS_LABEL[status]}
    >
      {CHECK_PATHS[status].map((d) => (
        <Path
          key={d}
          d={d}
          stroke={tint}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </Svg>
  );
}
