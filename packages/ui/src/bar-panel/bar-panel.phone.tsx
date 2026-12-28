import type { ReactNode } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SheetRecord, useSheetCloseHow } from "@repo/hooks/sheet-record";
import type { SheetCloseHow } from "@repo/hooks/sheet-record";
import { CONTROL_WORDS } from "@repo/validation";
import {
  color,
  entryText,
  opacity,
  radius,
  scrollbar,
  size,
  space,
} from "@repo/theme/phone";
import { BarGrown } from "../bar/bar-grown.phone";
import { BarRow } from "../bar/bar-row.phone";
import { EdgeTaken } from "../edge/edge.phone";
import { entryPaint, onKeyboardButton } from "../entry-paint/entry-paint.phone";
import { ClearButton } from "../field/field.phone";
import { pressTag } from "../press-name/press-name.phone";
import { useAccent } from "../around/around.phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";
import { BAR_WORD_MAX_SCALE } from "../stands-on/stands-on.phone";

type BarPanelProps = {
  /** By its X, or left some other way: only the X says they are done with it. */
  onClose: (how: SheetCloseHow) => void;
  /** What it is, for a screen reader and the record of its opening. */
  label: string;
  /** How tall the bar was, which it grows from and goes back to. */
  from: number;
  field: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    symbol?: SymbolName;
    /** With words typed, the X becomes this, and the field can be emptied. */
    send?: { label: string; onPress: () => void } | null;
  };
  children: ReactNode;
};

/**
 * What the bar's line opens (#9140): what someone can ask, find or make, with
 * the line to type in at the foot of it, where the bar was.
 *
 * It closes by its X, a tap outside, Android's back or a screen reader's
 * escape. Mount it to open it: the field starts focused each time.
 */
export function BarPanel({
  onClose,
  label,
  from,
  field,
  children,
}: BarPanelProps) {
  const accent = useAccent();
  const { closeHowRef, markClose } = useSheetCloseHow();
  const closeBy = (way: SheetCloseHow) => {
    markClose(way);
    onClose(way);
  };
  const send = field.value.trim() ? field.send : null;
  return (
    <>
      <SheetRecord name={label} closeHowRef={closeHowRef} />
      <BarGrown
        testID="bar-panel"
        label={label}
        from={from}
        onBack={() => closeBy("back")}
        onGone={() => onClose("app")}
        onOutside={() => closeBy("outside")}
      >
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.inside}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          indicatorStyle={scrollbar.indicatorOnPhone}
        >
          <EdgeTaken value>{children}</EdgeTaken>
        </ScrollView>
        <BarRow>
          <View style={[styles.well, { borderColor: accent.text }]}>
            {field.symbol ? (
              <Symbol name={field.symbol} tint={color.textMuted} />
            ) : null}
            <TextInput
              autoFocus
              value={field.value}
              onChangeText={field.onChange}
              placeholder={field.placeholder}
              accessibilityLabel={field.placeholder}
              returnKeyType={field.send ? "send" : "search"}
              onSubmitEditing={onKeyboardButton(() => send?.onPress())}
              submitBehavior="submit"
              autoCorrect={false}
              maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
              {...entryPaint(accent)}
              style={styles.input}
            />
            {send ? (
              <ClearButton
                label={CONTROL_WORDS.clear}
                onPress={() => field.onChange("")}
              />
            ) : null}
          </View>
          <Pressable
            {...pressTag(send ? "Send from the bar" : "Close the bar")}
            accessibilityRole="button"
            accessibilityLabel={send ? send.label : CONTROL_WORDS.close}
            onPress={send ? send.onPress : () => closeBy("x")}
            style={({ pressed }) => [
              styles.round,
              send && { backgroundColor: accent.primary },
              pressed && styles.pressed,
            ]}
          >
            <Symbol
              name={send ? "send" : "close"}
              tint={send ? accent.onPrimary : color.text}
            />
          </Pressable>
        </BarRow>
      </BarGrown>
    </>
  );
}

const styles = StyleSheet.create({
  body: { flexGrow: 0, flexShrink: 1 },
  inside: { paddingHorizontal: space[5], paddingTop: space[3] },
  well: {
    flex: 1,
    height: size.barControl,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.controlInset,
    borderRadius: radius.full,
    borderWidth: 1,
    backgroundColor: color.barWell,
  },
  input: { flex: 1, ...entryText("body"), color: color.text, padding: 0 },
  round: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillControl,
  },
  pressed: { opacity: opacity.pressed },
});
