import { View } from "react-native";
import {
  CONVERSATION_READ_STATUS_LABEL,
  type ConversationReadStatus,
} from "@repo/chat-core/channel-preview";
import { color } from "@repo/theme/phone";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * Whether your last direct message was read (#5519, R6DMs), on a row of
 * Messages: one check sent, two in the chapter's colour read. The server
 * says which, and honours each member's Read receipts switch
 * (`conversationReadStatus`). It is web's `ReadCheck`, on the same two
 * register symbols (`check`, `readAll`).
 */
export function ReadCheck({ status }: { status: ConversationReadStatus }) {
  const accent = useAccent();
  const tint = status === "read" ? accent.text : color.textFaint;
  return (
    <View
      testID={`read-check-${status}`}
      accessible
      accessibilityRole="image"
      accessibilityLabel={CONVERSATION_READ_STATUS_LABEL[status]}
    >
      <Symbol
        name={status === "read" ? "readAll" : "check"}
        size="small"
        tint={tint}
      />
    </View>
  );
}
