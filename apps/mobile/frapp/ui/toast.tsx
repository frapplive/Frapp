import { useEffect, useSyncExternalStore } from "react";
import { AccessibilityInfo, StyleSheet, Text } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { color, elevation, motion, radius, size, space, text } from "../theme";
import { useFloatingBarRoom } from "./glass-tab-bar";
import { Layer } from "./layer";
import { LinkButton } from "./section-header";

/**
 * A toast: one solid floating line at the foot of the screen, for something
 * that has just left it ("Deleted", "Moved to Minutes"), with at most one
 * action, usually Undo. The same call and the same rules as web's.
 *
 * It is never the only sign of a success the screen itself could show
 * (P4.7), never an error that needs reading (that is the error card, in
 * place), and never a stack: a new one replaces the one showing. It leaves
 * by itself after five seconds.
 */
export type ToastMessage = {
  /** What happened, in a few words. */
  line: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; onAction: () => void };
};

type Shown = ToastMessage & { id: number };

let current: Shown | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: Shown | null) {
  current = next;
  for (const listener of listeners) listener();
}

/** Shows a toast from anywhere in the new tree. */
export function toast(message: ToastMessage): void {
  publish({ ...message, id: nextId++ });
}

/** Takes the showing toast down (a test, or the thing it was about is back). */
export function dismissToast(): void {
  publish(null);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const TOAST_MILLISECONDS = 5000;

/**
 * Draws the showing toast, above whichever bar floats at the screen's foot.
 * Mounted once, by the shell.
 */
export function Toaster() {
  const shown = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const bottom = useFloatingBarRoom();
  useEffect(() => {
    if (!shown) return;
    AccessibilityInfo.announceForAccessibility(shown.line);
    const timer = setTimeout(() => {
      if (current?.id === shown.id) publish(null);
    }, TOAST_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [shown]);
  // A toast is about the screen it was shown on: when the new Frapp goes
  // away it goes too, and never comes back with a stale Undo.
  useEffect(() => () => publish(null), []);
  if (!shown) return null;
  return (
    // A layer of its own per toast, so a new one draws over whatever opened
    // since the last (a dialog, a sheet).
    <Layer passive key={shown.id}>
      <Animated.View
        entering={FadeIn.duration(motion.standard.duration)}
        exiting={FadeOut.duration(motion.standard.duration)}
        style={[styles.toast, { bottom }]}
        testID="toast"
      >
        <Text style={styles.line} numberOfLines={2}>
          {shown.line}
        </Text>
        {shown.action ? (
          <LinkButton
            label={shown.action.label}
            onPress={() => {
              const { onAction } = shown.action!;
              publish(null);
              onAction();
            }}
          />
        ) : null}
      </Animated.View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: space[4],
    maxWidth: size.toast,
    marginHorizontal: size.screenInset,
    paddingVertical: space[2.5],
    paddingLeft: space[4],
    paddingRight: space[4],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
    ...elevation("float"),
  },
  line: { flexShrink: 1, ...text("label", "semibold"), color: color.text },
});
