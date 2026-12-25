import { useEffect, type ReactNode } from "react";
import { AppState, BackHandler, StyleSheet, View } from "react-native";
import { useGlobalSearchParams, usePathname, useSegments } from "expo-router";
import { setApiReadListener } from "@repo/api-sdk";
import {
  contentAway,
  contentCovered,
  contentUncovered,
  phoneMoveTimer,
  useContentReady,
} from "../ui/content-ready";
import { moveScreenFor } from "./move-screen";

/**
 * Click to content on the phone (#7604), around every new-look screen, in the
 * shell and before the app (`StartLayout`): a touch or Android's Back key starts
 * the timer (seen in the capture phase and never taken, so every press still
 * reaches its control), as do the last digit of a code and the keyboard's own
 * button, which are no touches (`ui/code-boxes.tsx`, `ui/field.tsx`,
 * `ui/to-field.tsx`). The route's change is the frame that answered it, and
 * the route's marker, keyed on the route alone (`moveScreenFor`), ends it once
 * no skeleton shows on the focused screen (`ui/content-ready.ts`). API reads
 * are counted into the open move, and how many are still unanswered. When the
 * app goes to the background the open move ends there: a screen nobody is
 * looking at is not a wait (#8053).
 * While it is covered (`inactive`: Control Center, the shade, the app
 * switcher) the stall watch pauses and resumes when it is active (#8162).
 */
export function MoveTiming({ children }: { children: ReactNode }) {
  // Never taken off: the app and a screen before it can both be mounted, and
  // whichever went first would take it from the other.
  useEffect(() => void setApiReadListener(() => phoneMoveTimer.apiRead()), []);
  useEffect(() => {
    const state = AppState.addEventListener("change", (next) => {
      if (next === "background") contentAway();
      else if (next === "inactive") contentCovered();
      else if (next === "active") contentUncovered();
    });
    return () => state.remove();
  }, []);
  // Android's Back key moves too, with no touch to see it by.
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      phoneMoveTimer.press();
      return false;
    });
    return () => back.remove();
  }, []);
  return (
    <View
      style={styles.fill}
      onStartShouldSetResponderCapture={() => {
        phoneMoveTimer.press();
        console.warn("FRAPP_DIAG press");
        return false;
      }}
    >
      {/* Before the screens, so what one records as it first draws is its own. */}
      <RouteMarker />
      {children}
    </View>
  );
}

function RouteMarker() {
  const segments = useSegments();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const { screen, of, unmarked } = moveScreenFor(segments, pathname, params);
  useContentReady(screen, of, unmarked);
  return null;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
