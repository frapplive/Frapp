import type { RefObject } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { ASK_COPY, ASK_QUESTION_MAX_LENGTH } from "@repo/validation";
import { color, radius, size, space, text } from "../theme";
import { holdHoverWord, useHoverWord } from "../ui/hover-word";
import { SendButton } from "../ui/send-button";
import { Symbol } from "../ui/symbol";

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
 *
 * Under the box, one muted line says answers can be wrong (#7739), in both
 * layouts. Its owner's field block spaces the two.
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
  holdHoverWord(unmet);

  const send = (
    <View ref={anchor} collapsable={false}>
      <SendButton
        label={ASK_COPY.send}
        ready={!blocked}
        why={unmet}
        glyph="send"
        onPress={() => {
          if (unmet !== null) say(unmet);
          else if (!blocked) onSend();
        }}
      />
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
  const box = tall ? (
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
  return (
    <>
      {box}
      <Text style={styles.disclaimer}>{ASK_COPY.disclaimer}</Text>
    </>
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
  disclaimer: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
