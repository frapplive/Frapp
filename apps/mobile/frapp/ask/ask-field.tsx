import type { RefObject } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { ASK_COPY, ASK_QUESTION_MAX_LENGTH } from "@repo/validation";
import { color, radius, sendCorner, size, space, text } from "../theme";
import { useHoverWord } from "../ui/hover-word";
import { Symbol } from "../ui/symbol";
import { touchReach } from "../ui/touch";

/** Send is drawn 36 across and answers a touch across 44. */
const SEND_REACH = touchReach(size.control, { width: size.control });

/**
 * Frapp Intelligence's one field on the phone (R11Start, R11Answer): a
 * question or a request, typed in one place. Web's `frapp/ask/ask-field.tsx`
 * mirrored. On the start view it is the tall box under the greeting, its
 * spark and Send on a row under the words; under a conversation it is one
 * row pinned under the thread, as every chat's is. It grows with what is
 * typed, up to the field's tallest. Return is a new line, as in every
 * phone's chat; Send sends.
 *
 * Send is greyed with its reason while it can't send (`unmet`): a question
 * still being answered (R15Ask: "Send is greyed"). A press on it then says
 * why, as a greyed button does (principle 13).
 */
export function AskField({
  field,
  value,
  onChange,
  onSend,
  unmet,
  tall,
}: {
  field: RefObject<TextInput | null>;
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  /** Why Send can't send now, or null. Empty words grey it with no reason. */
  unmet: string | null;
  /** The start view's box. */
  tall: boolean;
}) {
  const { anchor, show: say, node: reason } = useHoverWord();
  const blocked = unmet !== null || value.trim().length === 0;

  const send = (
    <View ref={anchor} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={ASK_COPY.send}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{ disabled: blocked }}
        hitSlop={SEND_REACH}
        onPress={() => {
          if (unmet !== null) say(unmet);
          else if (!blocked) onSend();
        }}
        style={({ pressed }) => [
          styles.send,
          blocked
            ? styles.sendOff
            : pressed
              ? styles.sendPressed
              : styles.sendOn,
        ]}
      >
        <Symbol
          name="send"
          size="small"
          tint={blocked ? color.textOff : color.onMainButton}
        />
      </Pressable>
      {reason}
    </View>
  );
  const spark = <Symbol name="ask" size="small" tint={color.textMuted} />;
  const words = (
    <TextInput
      ref={field}
      multiline
      value={value}
      maxLength={ASK_QUESTION_MAX_LENGTH}
      placeholder={ASK_COPY.placeholder}
      placeholderTextColor={color.textFaint}
      accessibilityLabel={ASK_COPY.placeholder}
      onChangeText={onChange}
      style={[styles.words, tall ? styles.wordsTall : styles.wordsRow]}
    />
  );
  return tall ? (
    <View style={[styles.box, styles.boxTall]}>
      {words}
      <View style={styles.tallFoot}>
        {spark}
        {send}
      </View>
    </View>
  ) : (
    <View style={[styles.box, styles.boxRow]}>
      <View style={styles.sparkSlot}>{spark}</View>
      {words}
      {send}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    borderColor: color.fieldEdge,
    backgroundColor: color.fillField,
  },
  boxTall: {
    gap: space[1],
    borderRadius: radius.group,
    paddingHorizontal: space[4],
    paddingTop: space[2.5],
    paddingBottom: space[2],
  },
  boxRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[2.5],
    minHeight: size.composer,
    borderRadius: radius.composer,
    paddingVertical: space[1.5],
    paddingRight: space[1.5],
    paddingLeft: space[4],
  },
  tallFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sparkSlot: { height: size.control, justifyContent: "center" },
  words: {
    ...text("body"),
    color: color.text,
    paddingVertical: space[1.5],
    textAlignVertical: "top",
  },
  // The start box: about two lines tall at least (web's two rows), and the
  // box's whole width.
  wordsTall: { minHeight: size.composer, maxHeight: size.fieldAreaTall },
  wordsRow: { flex: 1, maxHeight: size.fieldArea },
  send: {
    width: size.control,
    height: size.control,
    borderRadius: sendCorner(size.control),
    alignItems: "center",
    justifyContent: "center",
  },
  sendOn: { backgroundColor: color.mainButton },
  sendPressed: { backgroundColor: color.mainButtonPressed },
  sendOff: { backgroundColor: color.fillActive },
});
