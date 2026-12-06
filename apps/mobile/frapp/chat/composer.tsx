import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { COMPOSER_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { useAccent } from "../ui/provider";
import { Symbol } from "../ui/symbol";

/**
 * The one-row composer on the phone (#6851, the phone's half of
 * R6Composer): the field, growing to a few lines, and Send, greyed while
 * there is nothing to send. The draft is the channel's own
 * (`useChatChannel().draft`), so it survives leaving and coming back.
 *
 * Offline it stays open: a message goes to the outbox and is sent when the
 * connection is back (realtime-resilience rule 6). A thread's reply has no
 * outbox, so there the screen passes `hold`: the line says why, and Send
 * waits while the field still takes words (web's `hold`). The plus, `@` and
 * `+` come in their own steps (4g, 4h).
 */
export function Composer({
  placeholder,
  draft,
  onDraft,
  onSend,
  canSend,
  error,
  hold = null,
  onTyping,
}: {
  /** "Message # Brothers". */
  placeholder: string;
  draft: string;
  onDraft: (body: string) => void;
  /** Sends the draft; the channel's hook empties it once queued. */
  onSend: () => void;
  /** False until chat is ready on this phone (the viewer resolving). */
  canSend: boolean;
  /** A send the outbox refused, in plain words. */
  error: string | null;
  /** Why Send waits (a thread's reply, offline), or `null`. */
  hold?: string | null;
  /** Each keystroke, for who-is-typing (a thread's). */
  onTyping?: () => void;
}) {
  const accent = useAccent();
  const empty = draft.trim().length === 0;
  const ready = canSend && !empty && !hold;
  return (
    <View style={styles.wrap}>
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {hold ? (
        <Text accessibilityRole="alert" style={styles.hold}>
          {hold}
        </Text>
      ) : null}
      <View style={styles.bar}>
        <TextInput
          value={draft}
          onChangeText={(body) => {
            onDraft(body);
            if (body) onTyping?.();
          }}
          placeholder={placeholder}
          placeholderTextColor={color.textFaint}
          accessibilityLabel={placeholder}
          multiline
          style={styles.field}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={COMPOSER_WORDS.send}
          accessibilityHint={empty ? COMPOSER_WORDS.nothingToSend : undefined}
          accessibilityState={{ disabled: !ready }}
          disabled={!ready}
          onPress={onSend}
          style={[
            styles.send,
            { backgroundColor: ready ? accent.primary : color.fillField },
          ]}
        >
          <Symbol
            name="message"
            size="small"
            tint={ready ? accent.onPrimary : color.textOff}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: size.screenInset,
    paddingTop: space[1.5],
    paddingBottom: space[2],
    gap: space[1],
  },
  error: { ...text("small"), color: color.bad },
  hold: { ...text("small"), color: color.textMuted },
  bar: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[2],
    minHeight: size.composer,
    paddingLeft: size.controlInset,
    paddingRight: space[1.5],
    paddingVertical: space[1.5],
    borderRadius: radius.field,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.fieldEdge,
    backgroundColor: color.pane,
  },
  field: {
    flex: 1,
    ...text("body"),
    color: color.text,
    maxHeight: size.fieldArea,
    paddingVertical: space[1.5],
  },
  send: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
