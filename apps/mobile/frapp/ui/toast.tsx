import { useEffect, useRef, useSyncExternalStore } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Text } from "react-native";
import { usePathname } from "expo-router";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { CONTROL_WORDS, toastSpokenLine } from "@repo/validation";
import { color, lifted, motion, radius, size, space, text } from "../theme";
import { IconButton } from "./button";
import { Layer } from "./layer";
import { useUi } from "./provider";
import { LinkButton } from "./section-header";

/**
 * A toast: one solid floating line that comes down from the top of the
 * screen, for something that has just left it ("Deleted", "Moved to
 * Minutes"), with at most one action, usually Undo. The same call and the
 * same rules as web's; only its place differs, since the foot of a phone
 * is where the keyboard, the composer and the bars are (Paul, 2026-12-15,
 * #8045: every phone toast drops from the top).
 *
 * It is never the only sign of a success the screen itself could show
 * (P4.7), never an error that needs reading (that is the error card, in
 * place), and never a stack: a new one replaces the one showing.
 *
 * It leaves by itself after five seconds, and a screen reader is told its
 * line and that its action is there. Five seconds is not long enough to find
 * and reach an Undo with VoiceOver or TalkBack, so with a screen reader on a
 * toast that has an action stays until it is acted on or dismissed, and
 * carries a Dismiss for that (and VoiceOver's two-finger scrub). On Android
 * with no screen reader, a toast with an action stays as long as the
 * person's "Time to take action" setting asks. A `lasting` one stays until
 * its Dismiss is pressed, as web's does.
 *
 * A toast that waits for its action follows the person to the next screen,
 * since the one `Toaster` sits over all of them, so delete and then back to
 * the list still offers Undo. It comes down on the second move to another
 * screen after it appeared, so an action never runs long after from
 * somewhere unrelated (#6898), with no time limit to beat. A `lasting` one
 * stays through any number of moves.
 */
export type ToastMessage = {
  /** What happened, in a few words. */
  line: string;
  /**
   * The name it is recorded under when it shows (#8313), when the line is
   * built at runtime (a member's name, a reason). Fixed wording needs none:
   * the line is the name (`press-name.ts`).
   */
  track?: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; track?: string; onAction: () => void };
  /**
   * Stays until dismissed: a post that went but couldn't be confirmed, said
   * until read, so nobody makes it twice (web's `lasting`).
   */
  lasting?: boolean;
};

type Shown = ToastMessage & { id: number };

let current: Shown | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: Shown | null) {
  current = next;
  for (const listener of listeners) listener();
}

/**
 * What failed and why, as one toast line: "Couldn't pin message. You can't
 * pin here." (web's `toastLine`). A reason that already starts with the
 * title isn't given it twice, and an empty one leaves the title alone.
 */
export function toastLine(title: string, reason: string): string {
  const head = title.trim();
  const tail = reason.trim();
  if (!tail) return head;
  if (tail.startsWith(head)) return tail;
  return /[.!?]$/.test(head) ? `${head} ${tail}` : `${head}. ${tail}`;
}

/**
 * Shows a toast from anywhere in the new tree. Returns its id, for taking
 * down that one toast once what it offers is gone (`dismissToast`).
 */
export function toast(message: ToastMessage): number {
  captureUiEvent("toast-shown", {
    toast: message.track ?? message.line,
    tone: message.action ? "action" : "plain",
  });
  const id = nextId++;
  publish({ ...message, id });
  return id;
}

/**
 * Takes the showing toast down (a test, or the thing it was about is back).
 * With an id, only that toast: one that has since been replaced stays.
 */
export function dismissToast(id?: number): void {
  if (id !== undefined && current?.id !== id) return;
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
 * How long a toast with an action stays without a screen reader: five
 * seconds, or on Android longer where the person's "Time to take action"
 * setting asks. A caller whose action lapses with the toast (End meeting's
 * Undo, #8045) waits as long.
 */
export async function actionToastMillis(): Promise<number> {
  if (Platform.OS !== "android") return TOAST_MILLISECONDS;
  try {
    const asked =
      await AccessibilityInfo.getRecommendedTimeoutMillis(TOAST_MILLISECONDS);
    return Math.max(asked, TOAST_MILLISECONDS);
  } catch {
    return TOAST_MILLISECONDS;
  }
}

/**
 * Draws the showing toast under the status bar, clear of the notch.
 * Mounted once, by the shell.
 */
export function Toaster() {
  const shown = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const top = useSafeAreaInsets().top + space[2];
  const { screenReader } = useUi();
  // Said once per toast, not again when a screen reader comes on under it.
  useEffect(() => {
    if (!shown) return;
    AccessibilityInfo.announceForAccessibility(
      toastSpokenLine(shown.line, shown.action?.label),
    );
  }, [shown]);
  const waitsForAction =
    shown?.lasting !== true && Boolean(shown?.action) && screenReader;
  const waits = shown?.lasting === true || waitsForAction;
  useComesDownOnSecondMove(shown, waitsForAction);
  useEffect(() => {
    if (!shown || waits) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const leaveAfter = (milliseconds: number) => {
      if (over) return;
      timer = setTimeout(() => {
        if (current?.id === shown.id) publish(null);
      }, milliseconds);
    };
    // Only Android has a setting for how long something with an action
    // stays; anywhere else the call answers what it was given.
    if (shown.action && Platform.OS === "android") {
      void actionToastMillis().then(leaveAfter);
    } else leaveAfter(TOAST_MILLISECONDS);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [shown, waits]);
  // When the new Frapp goes away the toast goes too, and never comes back
  // with a stale Undo.
  useEffect(() => () => publish(null), []);
  if (!shown) return null;
  return (
    // A layer of its own per toast, so a new one draws over whatever opened
    // since the last (a dialog, a sheet).
    <Layer passive key={shown.id}>
      <Animated.View
        entering={FadeInUp.duration(motion.standard.duration)}
        exiting={FadeOutUp.duration(motion.standard.duration)}
        style={[styles.toast, waits && styles.dismissable, { top }]}
        testID="toast"
        onAccessibilityEscape={waits ? () => dismissToast() : undefined}
      >
        <Text style={styles.line} numberOfLines={2}>
          {shown.line}
        </Text>
        {shown.action ? (
          <LinkButton
            label={shown.action.label}
            track={shown.action.track}
            onPress={() => {
              const { onAction } = shown.action!;
              publish(null);
              onAction();
            }}
          />
        ) : null}
        {waits ? (
          <IconButton
            symbol="close"
            label={CONTROL_WORDS.dismiss}
            size="base"
            onPress={() => dismissToast()}
          />
        ) : null}
      </Animated.View>
    </Layer>
  );
}

/**
 * Takes a toast that waits for its action down on the second move to another
 * screen after it appeared (#6898). The first is usually the move it was
 * shown with (delete, then back to the list), which happens in the same
 * render as the toast or just after: either way it is counted from the
 * screen the `Toaster` last drew under before the toast.
 */
function useComesDownOnSecondMove(
  shown: Shown | null,
  waitsForAction: boolean,
): void {
  const pathname = usePathname();
  const lastPath = useRef(pathname);
  const watched = useRef<{ id: number; path: string; moves: number } | null>(
    null,
  );
  useEffect(() => {
    const before = lastPath.current;
    lastPath.current = pathname;
    if (!shown || !waitsForAction) {
      watched.current = null;
      return;
    }
    let watch = watched.current;
    if (watch?.id !== shown.id) {
      watch = { id: shown.id, path: before, moves: 0 };
      watched.current = watch;
    }
    if (pathname === watch.path) return;
    watch.path = pathname;
    watch.moves += 1;
    if (watch.moves >= 2) dismissToast(shown.id);
  }, [shown, waitsForAction, pathname]);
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
    ...lifted("onPage"),
  },
  // The Dismiss is a round control with its own room around its symbol.
  dismissable: { paddingRight: space[2] },
  line: { flexShrink: 1, ...text("label", "semibold"), color: color.text },
});
