import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { phoneMoveTimer } from "./content-ready";

const listeners = new Set<() => void>();

/** Calls `listener` as each touch lands, wherever it lands. */
export function onTouch(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The touches that click to content is timed from (#7604), and that
 * {@link onTouch} tells. It goes around the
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
        for (const listener of listeners) listener();
        return false;
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
