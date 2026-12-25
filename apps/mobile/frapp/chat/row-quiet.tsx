import { Pressable, StyleSheet, Text, View } from "react-native";
import { auditLineText, type SystemAuditPayload } from "@repo/chat-core/cards";
import type { ChatMessage } from "@repo/chat-core/types";
import { formatMessageTime } from "@repo/formatting";
import { useLocalDay } from "@repo/hooks/use-now";
import { MESSAGE_WORDS } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { emojiText } from "../ui/emoji";
import { accessibilityActionProps, messageActionsAction } from "./row-actions";
import type { RowKit } from "./row-kit";
import { dismissKeyboard, useRowHold } from "./row-press";
import { rowStyles } from "./row-styles";

/**
 * A chapter change the `#chapter-audit` mirror wrote (`kind:
 * "system_audit"` with a payload): one quiet line, who did what and to
 * which fields, then the time (`auditLineText`), web's `AuditLine` on the
 * phone, and Pinned after it when it is. The server's other notices carry
 * no payload and stay messages from Frapp.
 *
 * It is still a message: press and hold opens its sheet, where a pinned or
 * flagged entry is unpinned or unflagged, and a screen reader finds the
 * same sheet as the line's "Message actions". A jump that lands on it
 * lights it, and it stays lit while its sheet is up, as any row does.
 */
export function AuditRow({
  message,
  audit,
  kit,
  lit = false,
}: {
  message: ChatMessage;
  audit: SystemAuditPayload;
  kit: RowKit;
  lit?: boolean;
}) {
  const { phrase, detail } = auditLineText(audit);
  const actor = audit.actor_user_id ? kit.nameOf(audit.actor_user_id) : null;
  // Read so the day words move when the day turns (#8536).
  useLocalDay();
  const time = formatMessageTime(message.created_at);
  const pinned = !message.is_deleted && message.is_pinned;
  const { open, hold, held } = useRowHold(message, kit);
  const line = actor ? `${actor} ${phrase}` : phrase;
  return (
    <Pressable
      testID="audit-line"
      accessible
      onPress={dismissKeyboard}
      onLongPress={hold}
      accessibilityLabel={[
        line,
        detail,
        time,
        pinned ? MESSAGE_WORDS.pinned : null,
      ]
        .filter(Boolean)
        .join(", ")}
      {...accessibilityActionProps(open ? [messageActionsAction(open)] : [])}
      style={[
        rowStyles.row,
        styles.row,
        lit && rowStyles.lit,
        held && rowStyles.held,
      ]}
    >
      <View style={rowStyles.lead} />
      <Text style={styles.audit}>
        {emojiText(line, "meta")}
        {detail ? `: ${detail}` : null}
        <Text style={rowStyles.small}>{`  ${time}`}</Text>
        {pinned ? (
          <Text style={rowStyles.small}>{`  ${MESSAGE_WORDS.pinned}`}</Text>
        ) : null}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: space[1] },
  audit: { ...text("meta"), color: color.textMuted, flex: 1, minWidth: 0 },
});
