import { type Ref, useContext } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useGuardedBySwipe } from "@repo/ui/phone/swipe-claim";
import { color, opacity, radius, size, space } from "@repo/theme/phone";
import { Glass } from "@repo/ui/phone/glass";
import { MarkInHeader } from "@repo/ui/phone/header-marks";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

type StatusMarkProps = {
  symbol: SymbolName;
  /** The state's colour: `color.bad`, `color.warn`, the chapter's text colour. */
  tint: string;
  /** Another state's colour, as a dot on the round's edge: there is more to read. */
  also?: string;
  /** What a screen reader hears: the whole sentence, never the colour. */
  label: string;
  /** What a press does, for a screen reader. */
  hint?: string;
  onPress: () => void;
  /** It has opened its words beside itself. */
  expanded?: boolean;
  /** The round's view, so a bubble can open beside it. */
  ref?: Ref<View>;
};

/**
 * Something the app has to say, as a symbol the size of the header's other
 * buttons (Paul's pick, 2026-12-15: "Symbol beside the menu"; status as
 * symbols, never a text pill). In a header it is bare, as they are; floating
 * over a page read past its header, it is in a round of glass. It is drawn only while
 * there is something to say, and a press opens what it stands for: its
 * sentence beside it, or the screen it names. Web's form is the sidebar's
 * symbol before the bell (`apps/web/frapp/shell/connection-mark.tsx`).
 */
export function StatusMark({
  symbol,
  tint,
  also,
  label,
  hint,
  onPress,
  expanded,
  ref,
}: StatusMarkProps) {
  // A flick that starts on the mark is a swipe, not a press, as on the
  // header's other buttons (`packages/ui/src/swipe-claim`).
  const press = useGuardedBySwipe(onPress) ?? undefined;
  const inHeader = useContext(MarkInHeader);
  const face = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={press}
      style={({ pressed }) => [styles.face, pressed && styles.pressed]}
    >
      <Symbol name={symbol} tint={tint} />
    </Pressable>
  );
  return (
    <View ref={ref} collapsable={false}>
      {inHeader ? (
        <View style={styles.bare}>{face}</View>
      ) : (
        <Glass style={styles.round}>{face}</Glass>
      )}
      {also ? (
        <View
          pointerEvents="none"
          style={[
            styles.also,
            inHeader && styles.alsoBare,
            { backgroundColor: also },
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  round: { width: size.touch, height: size.touch, borderRadius: radius.full },
  bare: { width: size.touch, height: size.touch },
  face: { flex: 1, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: opacity.pressed },
  // On the round's upper end, ringed in the ground so it reads on glass.
  also: {
    position: "absolute",
    top: 0,
    right: 0,
    width: size.dot,
    height: size.dot,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.ground,
  },
  // With no round, on the symbol's own corner.
  alsoBare: { top: space[2], right: space[2] },
});
