import type { ReactNode } from "react";
import { type GestureResponderEvent, StyleSheet, View } from "react-native";
import { phoneMoveTimer } from "./content-ready";

let held = false;
const listeners = new Set<() => void>();

/** Whether a finger is on the screen. */
export const isHeld = (): boolean => held;

/**
 * Calls `listener` at each sign that the phone is in use: a finger lands, the
 * last one lifts, or a screen scrolls. A screen reader's own swipes from row
 * to row reach no app, so only the scrolling they cause is told.
 */
export function onStir(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tells {@link onStir}'s listeners. `Screen` calls it as it scrolls. */
export function stir(): void {
  for (const listener of listeners) listener();
}

function lift({ nativeEvent }: GestureResponderEvent): void {
  if (nativeEvent.touches.length > 0) return;
  held = false;
  stir();
}

/**
 * The touches that click to content is timed from (#7604), and that
 * {@link onStir} tells. It goes around the
 * layers as well as the screens: a menu's choice opens a screen too, and
 * unseen here it was timed from the tap that opened the menu, with the
 * reading of it counted as a wait. A touch is watched as it lands and
 * never taken, so every press still reaches its control. A swipe back is told
 * by the stack (`swipeBackListeners`), since a touch looks the same as it lands.
 */
export function TouchTiming({ children }: { children: ReactNode }) {
  return (
    <View
      style={styles.fill}
      onStartShouldSetResponderCapture={() => {
        phoneMoveTimer.press();
        held = true;
        stir();
        return false;
      }}
      onTouchEnd={lift}
      onTouchCancel={lift}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
