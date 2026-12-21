import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { usePathname } from "expo-router";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  createToastStore,
  useFailureToast,
  useSecondMoveDismiss,
  type ToastedFailure,
  type ToastMessage,
} from "@repo/hooks/toast-store";
import {
  CONTROL_WORDS,
  TOAST_RETRY_WORD,
  toastLine,
  toastSpokenLine,
} from "@repo/validation";
import { color, lifted, motion, radius, size, space, text } from "../theme";
import { IconButton } from "./button";
import { Layer } from "./layer";
import { useUi } from "./provider";
import { LinkButton } from "./section-header";
import { Symbol } from "./symbol";

/**
 * A toast: one solid floating line that comes down from the top of the
 * screen, for something that has just left it ("Deleted", "Moved to
 * Minutes"), with at most one action, usually Undo. The same call and the
 * same rules as web's; only its place differs, since the foot of a phone
 * is where the keyboard, the composer and the bars are (Paul, 2026-12-15,
 * #8045: every phone toast drops from the top).
 *
 * It is never the only sign of a success the screen itself could show
 * (P4.7) and never a stack: a new one replaces the one showing.
 *
 * An action that failed is an error toast (`tone: "error"`, #8544): the
 * problem symbol in the bad colour, what failed and why, Try again where
 * that can work, and an X. It stays until answered, or until its caller
 * takes it down (`useErrorToast`); an ordinary toast only covers it for its
 * five seconds. It stands under the header, so Back stays in reach. A screen that couldn't load is an error card instead, and a
 * field's check stays beside its field.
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
 * A toast that waits for an answer follows the person to the next screen,
 * since the one `Toaster` sits over all of them, so delete and then back to
 * the list still offers Undo. It comes down on the second move to another
 * screen after it appeared, so an action never runs long after from
 * somewhere unrelated (#6898), with no time limit to beat. A `lasting` one
 * stays through any number of moves.
 */
const store = createToastStore();

export { toastLine };

/**
 * Shows a toast from anywhere in the new tree. Returns its id, for taking
 * down that one toast once what it offers is gone (`dismissToast`).
 */
export function toast(message: ToastMessage): number {
  return store.show(message);
}

/**
 * Takes the showing toast down (a test, or the thing it was about is back).
 * With an id, only that toast: one that has since been replaced stays.
 */
export function dismissToast(id?: number): void {
  store.dismiss(id);
}

/**
 * Says a failure in one error toast while it lasts (`useFailureToast`): a
 * photo that didn't upload, an edit that didn't save.
 */
export function useErrorToast(failure: ToastedFailure | null): void {
  useFailureToast(store, TOAST_RETRY_WORD, failure);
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

const nothing = () => null;

/**
 * Draws the showing toast under the status bar, clear of the notch.
 * Mounted once, by the shell.
 */
export function Toaster() {
  const shown = useSyncExternalStore(store.subscribe, store.current, nothing);
  const under = useSafeAreaInsets().top + space[2];
  const { screenReader } = useUi();
  // Said once per toast, not again when a screen reader comes on under it,
  // or when an error comes back from under a newer toast.
  const lastSaid = useRef(0);
  useEffect(() => {
    if (!shown || shown.id <= lastSaid.current) return;
    lastSaid.current = shown.id;
    AccessibilityInfo.announceForAccessibility(
      toastSpokenLine(shown.line, shown.action?.label),
    );
  }, [shown]);
  const error = shown?.tone === "error";
  // One that stays would keep Back and the title covered, so an error stands
  // under the header rather than over it.
  const top = error ? under + size.touch + space[2] : under;
  const waitsForAnswer =
    shown?.lasting !== true &&
    (error || (Boolean(shown?.action) && screenReader));
  const waits = shown?.lasting === true || waitsForAnswer;
  useSecondMoveDismiss(
    shown && waitsForAnswer ? shown.id : null,
    usePathname(),
    store.dismiss,
  );
  useEffect(() => {
    if (!shown || waits) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const leaveAfter = (milliseconds: number) => {
      if (over) return;
      timer = setTimeout(() => {
        store.dismiss(shown.id);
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
  useEffect(() => () => store.dismiss(), []);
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
        onAccessibilityEscape={
          waits ? () => store.press(shown.id, "dismiss") : undefined
        }
      >
        {error ? (
          <View style={styles.problem}>
            <Symbol name="problem" tint={color.bad} />
          </View>
        ) : null}
        <Text style={styles.line} numberOfLines={error ? 4 : 2}>
          {shown.line}
        </Text>
        {shown.action ? (
          <LinkButton
            label={shown.action.label}
            track={shown.action.track}
            onPress={() => {
              const { onAction } = shown.action!;
              store.press(shown.id, "action");
              onAction();
            }}
          />
        ) : null}
        {waits ? (
          <IconButton
            symbol="close"
            label={CONTROL_WORDS.dismiss}
            size="base"
            onPress={() => store.press(shown.id, "dismiss")}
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
    ...lifted("onPage"),
  },
  // The Dismiss is a round control with its own room around its symbol.
  dismissable: { paddingRight: space[2] },
  // Its line follows it closer than a control follows the line.
  problem: { marginRight: -space[2] },
  line: { flexShrink: 1, ...text("label", "semibold"), color: color.text },
});
