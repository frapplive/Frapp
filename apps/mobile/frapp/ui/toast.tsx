import { useEffect, useSyncExternalStore } from "react";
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
import { tellWith } from "@repo/hooks/use-failure-line";
import { useFailureOver } from "@repo/hooks/use-failure-over";
import { useSecondMove } from "@repo/hooks/use-second-move";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  CONTROL_WORDS,
  ERROR_CARD_WORDS,
  toastSpokenLine,
} from "@repo/validation";
import {
  color,
  lifted,
  motion,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Layer } from "@repo/ui/phone/layer";
import { useUi } from "@repo/ui/phone/around";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * A toast: one solid floating line that comes down from the top of the
 * screen, for something that has just left it ("Deleted", "Moved to
 * Minutes"), with at most one action, usually Undo. The same call and the
 * same rules as web's; only its place differs, since the foot of a phone
 * is where the keyboard, the composer and the bars are (Paul, 2026-12-15,
 * #8045: every phone toast drops from the top).
 *
 * It is never the only sign of a success the screen itself could show, and
 * never a stack: a new one replaces the one showing.
 *
 * Something the member did that failed is an error toast (`errorToast`,
 * Paul, 2026-12-21, #8544): the problem symbol in the bad colour, one line
 * saying what failed and why, Try again only where trying again can work.
 * It stays until it is acted on or closed, or until the failure clears and
 * its caller takes it down (`dismissToast(id)`), and comes down on the
 * second move to another screen, as an Undo does. A thing still on screen
 * that failed (a photo, a message) keeps its own mark too. A screen that
 * couldn't load keeps its error card in place, and a field check stays
 * beside its field.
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
   * the line is the name (`press-name`).
   */
  track?: string;
  /** The one action it offers, and what pressing it does. */
  action?: { label: string; track?: string; onAction: () => void };
  /**
   * Stays until dismissed: a post that went but couldn't be confirmed, said
   * until read, so nobody makes it twice (web's `lasting`).
   */
  lasting?: boolean;
  /**
   * Said on a screen before the app, and still news in the app that opens
   * over it: the app's own `Toaster` goes on showing it.
   */
  intoApp?: boolean;
  /** Something the member did failed: see `errorToast`. */
  tone?: "error";
};

/** What failed and why, as one line, beside the toast that says it. */
export { toastLine } from "@repo/validation";

type Shown = ToastMessage & { id: number };

let current: Shown | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: Shown | null) {
  current = next;
  for (const listener of listeners) listener();
}

/**
 * Shows a toast from anywhere in the new tree. Returns its id, for taking
 * down that one toast once what it offers is gone (`dismissToast`).
 */
export function toast(message: ToastMessage): number {
  captureUiEvent("toast-shown", {
    toast: message.track ?? message.line,
    tone: message.tone ?? (message.action ? "action" : "plain"),
  });
  const id = nextId++;
  publish({ ...message, id });
  return id;
}

/**
 * Says that something the member did failed: one line, what then why
 * (`toastLine`), with Try again when `retry` is given, which only a failure
 * that trying again can fix should be. Returns its id, so the caller can
 * take it down once the failure clears by itself.
 */
export function errorToast(message: {
  line: string;
  track?: string;
  retry?: () => void;
  /** Stays through any number of moves: it holds words kept nowhere else. */
  lasting?: boolean;
  intoApp?: boolean;
}): number {
  return toast({
    line: message.line,
    track: message.track,
    tone: "error",
    lasting: message.lasting,
    intoApp: message.intoApp,
    action: message.retry
      ? {
          label: ERROR_CARD_WORDS.retry,
          track: `${message.track ?? message.line}: try again`,
          onAction: message.retry,
        }
      : undefined,
  });
}

/**
 * How a shared hook says that something is done or that it failed
 * (`tellWith`): a plain toast, or the error toast.
 */
export const { tellAs, tellNoticeAs } = tellWith({ toast, errorToast });

/**
 * Takes the showing toast down (a test, or the thing it was about is back).
 * With an id, only that toast: one that has since been replaced stays.
 * Whether it took one down.
 */
export function dismissToast(id?: number): boolean {
  if (id !== undefined && current?.id !== id) return false;
  publish(null);
  return true;
}

/**
 * Takes down the error toast said under `track` (its line, when it has none),
 * if that is what shows: the member does the same thing again, or it has gone
 * through with nothing to say, so what failed is over.
 */
export function clearFailure(track: string): void {
  if (current?.tone !== "error") return;
  if ((current.track ?? current.line) === track) publish(null);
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

/** The last toast a screen reader was told of. */
let announced = 0;

/**
 * Draws the showing toast under the status bar, clear of the notch.
 * Mounted once by the shell, and once by the screens before it.
 */
export function Toaster() {
  const shown = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  const top = useSafeAreaInsets().top + space[2];
  const { screenReader } = useUi();
  // Said once per toast, not again when a screen reader comes on under it or
  // the app's Toaster takes it over.
  useEffect(() => {
    if (!shown || shown.id === announced) return;
    announced = shown.id;
    AccessibilityInfo.announceForAccessibility(
      toastSpokenLine(shown.line, shown.action?.label),
    );
  }, [shown]);
  const error = shown?.tone === "error";
  const waitsForAction =
    shown?.lasting !== true &&
    (error || (Boolean(shown?.action) && screenReader));
  const waits = shown?.lasting === true || waitsForAction;
  useSecondMove(
    shown && waitsForAction ? shown.id : null,
    usePathname(),
    dismissToast,
  );
  // One with a Try again is its screen's to take down, and a lasting one
  // holds words kept nowhere else.
  useFailureOver(
    shown?.tone === "error" && !shown.action && !shown.lasting
      ? shown.id
      : null,
    dismissToast,
    TOAST_MILLISECONDS,
  );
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
  // When the screens it was over go away the toast goes too, and never comes
  // back with a stale Undo. One said for the app as well goes on, once.
  useEffect(
    () => () => {
      publish(current?.intoApp ? { ...current, intoApp: false } : null);
    },
    [],
  );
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
        {error ? (
          <View style={styles.symbol}>
            <Symbol name="problem" size="small" tint={color.bad} />
          </View>
        ) : null}
        {/* Why something failed is read to its end; anything else is short. */}
        <Text style={styles.line} numberOfLines={error ? undefined : 2}>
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
            size="small"
            track={error ? `${shown.track ?? shown.line}: close` : undefined}
            onPress={() => dismissToast()}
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
  // Keeps its size beside a line that wraps.
  symbol: { flexShrink: 0 },
  // The Dismiss is a round control with its own room around its symbol.
  dismissable: { paddingRight: space[2] },
  line: { flexShrink: 1, ...text("label", "semibold"), color: color.text },
});
