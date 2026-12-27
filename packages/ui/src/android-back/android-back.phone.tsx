import { useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";
import { useInFront } from "../in-front/in-front.phone";

/**
 * While `onBack` is given, Android's back button calls it and goes no
 * further: a layer closes, a step of a flow goes back a step.
 *
 * One subscription for as long as there is an answer, reading the latest:
 * Android asks the handler added last first, so adding it again on a render,
 * or when its screen is back in front, would put it above a sheet opened
 * since. While its screen is behind another, or `covered`, it passes the
 * press on instead.
 *
 * Nothing is held on web, which has no back button: react-native-web's
 * `BackHandler` only logs an error.
 */
export function useAndroidBack(
  onBack: (() => void) | undefined,
  covered = false,
): void {
  const behind = !useInFront() || covered;
  const answer = useRef(onBack);
  useEffect(() => {
    answer.current = behind ? undefined : onBack;
  }, [onBack, behind]);
  const answers = onBack !== undefined;
  useEffect(() => {
    if (!answers || Platform.OS === "web") return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (!answer.current) return false;
        answer.current();
        return true;
      },
    );
    return () => subscription.remove();
  }, [answers]);
}
