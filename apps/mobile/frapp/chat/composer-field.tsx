import { useState, type RefObject } from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
} from "react-native";
import {
  color,
  composerAnatomy as anatomy,
  opacity,
  text,
  useEntryPad,
  useOneEntryLine,
} from "@repo/theme/phone";
import { COMPOSER_QUIET_INK } from "../ui/on-wash";
import type { useFieldChips } from "./field-chips";
import type { useMentionList } from "./use-mention-list";

/**
 * What the box's shape follows (#7627): whether the field has focus, and
 * whether its words run past one line. Held by the composer, not the field,
 * because the field goes while dictation listens.
 */
export function useFieldShape(words: string, dictating: boolean) {
  const [focused, setFocused] = useState(false);
  const oneLine = Math.max(
    anatomy.control,
    useOneEntryLine(anatomy.field, anatomy.fieldPad),
  );
  // The field's words wrapped, and how long they were when they did. The
  // field is wider in two rows than in one, so a line that wraps in one row
  // fits in two: the box stays two rows until the words get shorter than
  // when they wrapped, or it would flip between the two for ever.
  const [wrappedAt, setWrappedAt] = useState<number | null>(null);
  if (wrappedAt !== null && words.length < wrappedAt && !words.includes("\n")) {
    // Shorter now: measured again as it draws (`measured`).
    setWrappedAt(null);
  }
  // The field goes while dictation listens or tidies, and an unmounted
  // field says no blur: it comes back let go.
  if (dictating && focused) setFocused(false);
  return {
    focused,
    setFocused,
    multiline: words.includes("\n") || wrappedAt !== null,
    /** One line's height, its pad in it. */
    oneLine,
    /** How tall the words drew. */
    measured: (height: number) => {
      // Only words count: an empty field is one line. A second line
      // adds a whole line's height, so more than the pad is a wrap.
      if (
        wrappedAt === null &&
        words.length > 0 &&
        height > oneLine + anatomy.fieldPad
      ) {
        setWrappedAt(words.length);
      }
    },
  };
}

/**
 * The field and its placeholder, drawn by us on one line that fades out at
 * its end: the system's wraps a long channel's name to two lines in a
 * one-row box, and the phone measured it as words (Paul, 2026-12-14). Give
 * it the same key in both shapes, so it is never remounted and keeps its
 * focus.
 */
export function ComposerField({
  field,
  words,
  drawn,
  label,
  placeholder,
  list,
  shape,
  stacked,
  locked,
  busy,
  isStaleEcho,
  onWords,
  onSelection,
}: {
  field: RefObject<TextInput | null>;
  words: string;
  /** The words as the field takes them, its picks drawn as chips. */
  drawn: ReturnType<typeof useFieldChips>;
  /** What a screen reader calls it. */
  label: string;
  placeholder: string;
  /** What the `@` and `+` list hears from the field. */
  list: ReturnType<typeof useMentionList>["fieldProps"];
  shape: ReturnType<typeof useFieldShape>;
  /** The box is two rows, so the words start at the box's own edge. */
  stacked: boolean;
  /** It takes no words now. */
  locked: boolean;
  /** Dimmed while the box waits for its send. */
  busy: boolean;
  /** Whether a change is the words just sent, put back (`useClearedOnSend`). */
  isStaleEcho: (words: string) => boolean;
  /** Each change the keyboard makes, after the list has it. */
  onWords: (words: string) => void;
  onSelection: (selection: { start: number; end: number }) => void;
}) {
  const pad = useEntryPad(anatomy.field, anatomy.fieldPad);
  const onSelectionChange: TextInputProps["onSelectionChange"] = (event) => {
    list.onSelectionChange(event);
    onSelection(event.nativeEvent.selection);
  };
  return (
    <View style={styles.fieldWrap}>
      {words.length === 0 && !locked ? (
        <Text
          testID="composer-placeholder"
          numberOfLines={1}
          ellipsizeMode="tail"
          pointerEvents="none"
          importantForAccessibility="no"
          accessibilityElementsHidden
          style={[styles.placeholder, stacked && styles.fieldStacked]}
        >
          {placeholder}
        </Text>
      ) : null}
      <TextInput
        ref={field}
        testID="composer-field"
        {...drawn}
        {...list}
        onChangeText={(next) => {
          if (isStaleEcho(next)) return;
          list.onChangeText(next);
          onWords(next);
        }}
        onSelectionChange={onSelectionChange}
        onFocus={() => {
          list.onFocus();
          shape.setFocused(true);
        }}
        onBlur={() => {
          list.onBlur();
          shape.setFocused(false);
        }}
        onContentSizeChange={(event) =>
          shape.measured(event.nativeEvent.contentSize.height)
        }
        accessibilityLabel={label}
        multiline
        editable={!locked}
        accessibilityState={{ busy: locked }}
        style={[
          styles.field,
          // Typed words level with the placeholder's, which is a `Text`.
          pad,
          stacked && styles.fieldStacked,
          // Emptied by a send, an iPhone's field can keep the height its
          // words had, with the cursor a line over the placeholder (Paul,
          // 2026-12-21, #8533): with no words it is told its height.
          Platform.OS === "ios" &&
            words.length === 0 && { height: shape.oneLine },
          busy && styles.fieldBusy,
        ]}
      />
    </View>
  );
}

// Every size, gap and colour here is the composer's anatomy
// (`composerAnatomy`), the same values web's stylesheet is written from.
const styles = StyleSheet.create({
  fieldWrap: { flex: 1, justifyContent: "flex-end" },
  // The placeholder sits where the field's first line does.
  placeholder: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    ...text(anatomy.field),
    // Muted, not faint: it sits on the box's glass (#8087).
    color: COMPOSER_QUIET_INK,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
  },
  field: {
    ...text(anatomy.field),
    // Android's field pads its sides by default; the placeholder doesn't.
    paddingHorizontal: 0,
    color: color.text,
    minHeight: anatomy.control,
    maxHeight: anatomy.fieldMax,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
    // Android's multiline field otherwise sets its words at the top.
    ...(Platform.OS === "android"
      ? { textAlignVertical: "center" as const }
      : {}),
  },
  // The words row: its words at the box's own start.
  fieldStacked: {
    paddingHorizontal: anatomy.fieldStart - anatomy.inset,
  },
  fieldBusy: { opacity: opacity.disabled },
});
