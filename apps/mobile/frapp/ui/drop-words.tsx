import {
  type ReactNode,
  type RefObject,
  useContext,
  useLayoutEffect,
} from "react";
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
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
import { DropRoomContext } from "./drop-foot";
import { DROP_QUIET_INK } from "./on-wash";
import { entryPaint } from "@repo/ui/phone/entry-paint";
import { useAccent } from "@repo/ui/phone/around";

/**
 * The words in a `DropFoot`'s well: a message, a question, a comment, a
 * recording's note. It grows with them to its tallest, then scrolls. Return
 * is a new line, as in every phone's chat; Send sends.
 *
 * The placeholder is drawn by us, on one line that fades out at its end: the
 * system's wraps a long channel's name to two lines in a one-row box, and the
 * phone measured it as words (Paul, 2026-12-14).
 */
export function DropWords({
  field,
  empty,
  placeholder,
  locked = false,
  busy = false,
  ...input
}: Omit<TextInputProps, "placeholder" | "style" | "multiline" | "editable"> & {
  field?: RefObject<TextInput | null>;
  /** Nothing is written, so the placeholder shows. */
  empty: boolean;
  placeholder: string;
  /** It takes no words now. */
  locked?: boolean;
  /** Dimmed while the box waits for its send. */
  busy?: boolean;
  /** The words, where some are drawn as chips. */
  children?: ReactNode;
}) {
  const accent = useAccent();
  // Its tallest is set in points for the app's own type size, so larger type
  // gets more of the screen, short of all of it.
  const { fontScale } = useWindowDimensions();
  const scale = Math.min(Math.max(1, fontScale), 1.5);
  const pad = useEntryPad(anatomy.field, anatomy.fieldPad);
  const oneLine = Math.max(
    anatomy.control,
    useOneEntryLine(anatomy.field, anatomy.fieldPad),
  );
  // Past a line they get the bar's whole width, and keep it until they are
  // gone: at that width they may fit a line again.
  const setTall = useContext(DropRoomContext);
  const line = (anatomy.control - 2 * anatomy.fieldPad) * fontScale;
  useLayoutEffect(() => {
    if (empty) setTall(false);
  }, [empty, setTall]);
  useLayoutEffect(() => () => setTall(false), [setTall]);
  return (
    <View style={styles.wrap}>
      {empty && !locked ? (
        <Text
          testID="drop-placeholder"
          numberOfLines={1}
          ellipsizeMode="tail"
          pointerEvents="none"
          importantForAccessibility="no"
          accessibilityElementsHidden
          style={styles.placeholder}
        >
          {placeholder}
        </Text>
      ) : null}
      <TextInput
        ref={field}
        accessibilityLabel={placeholder}
        {...entryPaint(accent)}
        {...input}
        multiline
        editable={!locked}
        onLayout={(event) => {
          if (!empty && event.nativeEvent.layout.height > oneLine + line / 2) {
            setTall(true);
          }
        }}
        accessibilityState={{ busy: locked }}
        style={[
          styles.words,
          { maxHeight: anatomy.fieldMax * scale },
          // Typed words level with the placeholder's, which is a `Text`.
          pad,
          // Emptied by a send, an iPhone's field can keep the height its
          // words had, with the cursor a line over the placeholder (Paul,
          // 2026-12-21, #8533): with no words it is told its height.
          Platform.OS === "ios" && empty && { height: oneLine },
          busy && styles.busy,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: "flex-end" },
  // The placeholder sits where the field's first line does.
  placeholder: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    ...text(anatomy.field),
    // Muted, not faint: it sits on glass (#8087).
    color: DROP_QUIET_INK,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
  },
  words: {
    ...text(anatomy.field),
    // Android's field pads its sides by default; the placeholder doesn't.
    paddingHorizontal: 0,
    color: color.text,
    minHeight: anatomy.control,
    paddingTop: anatomy.fieldPad,
    paddingBottom: anatomy.fieldPad,
    // Android's multiline field otherwise sets its words at the top.
    ...(Platform.OS === "android"
      ? { textAlignVertical: "center" as const }
      : {}),
  },
  busy: { opacity: opacity.disabled },
});
