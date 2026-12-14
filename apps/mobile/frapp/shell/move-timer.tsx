import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useGlobalSearchParams, usePathname } from "expo-router";
import { setApiReadListener } from "@repo/api-sdk";
import {
  nextFrame,
  phoneMoveTimer,
  useContentReady,
} from "../ui/content-ready";
import { moveScreenFor } from "./move-screen";

/**
 * Click to content on the phone (#7604), around every new-look screen: a
 * touch starts the timer (seen in the capture phase and never taken, so
 * every press still reaches its control), the route's change is the frame
 * that answered it, and the route's marker, keyed on the route alone
 * (`moveScreenFor`), ends it once no skeleton shows on the focused screen
 * (`ui/content-ready.ts`). API reads are counted into the open move.
 */
export function MoveTiming({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const { screen, of } = moveScreenFor(pathname, params);
  useContentReady(screen, of);
  const shown = useRef(of);
  useEffect(() => {
    if (shown.current === of) return;
    shown.current = of;
    nextFrame(() => phoneMoveTimer.responded());
  }, [of]);
  useEffect(() => setApiReadListener(() => phoneMoveTimer.apiRead()), []);
  return (
    <View
      style={styles.fill}
      onStartShouldSetResponderCapture={() => {
        phoneMoveTimer.press();
        return false;
      }}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
