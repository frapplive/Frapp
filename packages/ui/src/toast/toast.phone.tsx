import { useEffect } from "react";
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
import { useFailureOver } from "@repo/hooks/use-failure-over";
import { useSecondMove } from "@repo/hooks/use-second-move";
import { CONTROL_WORDS, toastSpokenLine } from "@repo/validation";
import { motion, size, space, timing } from "@repo/theme/phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { Layer } from "../layer/layer.phone";
import { useUi } from "../around/around.phone";
import { LinkButton } from "../link-button/link-button.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { dismissToast, keepForApp, useShownToast } from "./toast-store";
import { toastLook } from "./toast.look";

export * from "./toast-store";

const ui = phoneLook(toastLook);

const TOAST_MILLISECONDS = timing.toast;

/**
 * How long a toast with an action stays without a screen reader: `stays`, or
 * on Android longer where the person's "Time to take action" setting asks. A
 * caller whose action lapses with the toast (End meeting's Undo, #8045)
 * waits as long.
 */
export async function actionToastMillis(
  stays: number = TOAST_MILLISECONDS,
): Promise<number> {
  if (Platform.OS !== "android") return stays;
  try {
    const asked = await AccessibilityInfo.getRecommendedTimeoutMillis(stays);
    return Math.max(asked, stays);
  } catch {
    return stays;
  }
}

/** The last toast a screen reader was told of. */
let announced = 0;

/**
 * Draws the showing toast under the status bar, clear of the notch.
 * Mounted once by the shell, and once by the screens before it.
 *
 * A screen reader is told its line and that its action is there. Five seconds
 * is not long enough to find and reach an Undo with VoiceOver or TalkBack, so
 * with a screen reader on a toast that has an action stays until it is acted
 * on or dismissed, and carries a Dismiss for that (and VoiceOver's two-finger
 * scrub). On Android with no screen reader, a toast with an action stays as
 * long as the person's "Time to take action" setting asks.
 *
 * A toast that waits for its action follows the person to the next screen,
 * since the one `Toaster` sits over all of them, so delete and then back to
 * the list still offers Undo. It comes down on the second move to another
 * screen after it appeared, so an action never runs long after from
 * somewhere unrelated (#6898), with no time limit to beat. A `lasting` one
 * stays through any number of moves.
 */
export function Toaster() {
  const shown = useShownToast();
  const top = useSafeAreaInsets().top + space[2];
  const { screenReader } = useUi();
  // Said once per toast, not again when a screen reader comes on under it or
  // the app's Toaster takes it over.
  useEffect(() => {
    if (!shown || shown.id === announced) return;
    announced = shown.id;
    AccessibilityInfo.announceForAccessibility(
      toastSpokenLine(shown.spoken ?? shown.line, shown.action?.label),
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
      timer = setTimeout(() => dismissToast(shown.id), milliseconds);
    };
    // Only Android has a setting for how long something with an action
    // stays; anywhere else the call answers what it was given.
    const stays = shown.long ? timing.toastLong : TOAST_MILLISECONDS;
    if (shown.action && Platform.OS === "android") {
      void actionToastMillis(stays).then(leaveAfter);
    } else leaveAfter(stays);
    return () => {
      over = true;
      clearTimeout(timer);
    };
  }, [shown, waits]);
  // When the screens it was over go away the toast goes too, and never comes
  // back with a stale Undo. One said for the app as well goes on, once.
  useEffect(() => keepForApp, []);
  if (!shown) return null;
  const closes = waits || shown.long === true;
  const box = ui("box", { closes: closes ? "yes" : undefined });
  return (
    // A layer of its own per toast, so a new one draws over whatever opened
    // since the last (a dialog, a sheet).
    <Layer passive key={shown.id}>
      <Animated.View
        entering={FadeInUp.duration(motion.standard.duration)}
        exiting={FadeOutUp.duration(motion.standard.duration)}
        {...box}
        style={[box.style, styles.toast, { top }]}
        onAccessibilityEscape={closes ? () => dismissToast() : undefined}
      >
        {error ? (
          <View {...ui("symbol")}>
            <Symbol
              name="problem"
              size="small"
              tint={colorsOf(ui("symbol")).color}
            />
          </View>
        ) : null}
        {/* Why something failed is read to its end; anything else is short. */}
        <Text {...ui("line")} numberOfLines={error ? undefined : 2}>
          {shown.line}
        </Text>
        {shown.action ? (
          <LinkButton
            label={shown.action.label}
            track={shown.action.track}
            onPress={() => {
              const { onAction } = shown.action!;
              dismissToast();
              onAction();
            }}
          />
        ) : null}
        {closes ? (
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
    marginHorizontal: size.screenInset,
  },
});
