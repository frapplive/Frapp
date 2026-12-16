import type { RefObject } from "react";
import { StyleSheet, Text, type TextInput, View } from "react-native";
import { ASK_COPY, ASK_QUESTION_MAX_LENGTH } from "@repo/validation";
import { color, text } from "../theme";
import { holdHoverWord, useHoverWord } from "../ui/hover-word";
import { SendButton } from "../ui/send-button";
import { Symbol } from "../ui/symbol";
import { WriteBox } from "../ui/write-box";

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
  return (
    <>
      <WriteBox
        field={field}
        layout={tall ? "tall" : "row"}
        value={value}
        onChange={onChange}
        placeholder={ASK_COPY.placeholder}
        label={ASK_COPY.placeholder}
        maxLength={ASK_QUESTION_MAX_LENGTH}
        mark={<Symbol name="ask" size="small" tint={color.textMuted} />}
        send={send}
      />
      <Text style={styles.disclaimer}>{ASK_COPY.disclaimer}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  disclaimer: { ...text("meta"), color: color.textMuted, textAlign: "center" },
});
