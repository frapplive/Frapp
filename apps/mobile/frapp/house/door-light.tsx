import { useSyncExternalStore } from "react";
import { Image, Platform, StyleSheet, useWindowDimensions } from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { layer, motion, opacity, timing } from "@repo/theme/phone";
import { houseStill, stillPlace } from "./house-still";

/**
 * - `out`: nothing of it is on the phone.
 * - `ready`: the picture is loaded, and not shown yet.
 * - `on`: it is over everything.
 */
type Light = "out" | "ready" | "on";

/** How many pictures the app gets to draw after it is up, before the light goes. */
const APP_DRAWS = 3;

const isAndroid = () => Platform.OS === "android";

/**
 * The light inside the house's door, over the app while that is put on the
 * screen (web's house stays over it for the same reason).
 *
 * Android only. It takes the sign-in screens down, their drawing with them,
 * before it has the app to put there, and the app comes up a screen inside a
 * screen at a time. So a member who signed back in went from the open door to
 * the bare dark, and from that to the app. An iPhone keeps the drawing until
 * the app has faded in over it.
 */
function createDoorLight() {
  let light: Light = "out";
  let longest: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();
  const turn = (next: Light) => {
    if (light === next) return;
    light = next;
    listeners.forEach((listener) => listener());
  };
  const out = () => {
    clearTimeout(longest);
    turn("out");
  };
  return {
    now: () => light,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    /** The door is opening: have the picture loaded by the time it is wanted. */
    ready() {
      if (isAndroid() && light === "out") turn("ready");
    },
    /** They are sent into the app: the light stays until that is drawn, and never for long. */
    on() {
      if (!isAndroid()) return;
      clearTimeout(longest);
      longest = setTimeout(out, timing.houseStays);
      turn("on");
    },
    /** The app is on the screen. It draws itself in the next few pictures. */
    appIsUp() {
      if (light !== "on") return;
      let left = APP_DRAWS;
      const next = () => {
        if (left-- > 0) requestAnimationFrame(next);
        else out();
      };
      next();
    },
    /** They never went in. */
    notNeeded() {
      if (light === "ready") out();
    },
  };
}

export const doorLight = createDoorLight();

/** Drawn over every screen, by the root layout. */
export function DoorLight() {
  const light = useSyncExternalStore(
    doorLight.subscribe,
    doorLight.now,
    doorLight.now,
  );
  const window = useWindowDimensions();
  if (light === "out") return null;
  return (
    <Animated.View
      testID="door-light"
      style={[styles.over, light === "ready" ? styles.waits : null]}
      pointerEvents={light === "on" ? "auto" : "none"}
      importantForAccessibility="no-hide-descendants"
      // One that was never shown would flash as it faded.
      exiting={
        light === "on" ? FadeOut.duration(motion.standard.duration) : undefined
      }
    >
      <Image
        source={houseStill(window, "light")}
        style={stillPlace(window, { top: 0, bottom: 0 }, "light")}
        fadeDuration={0}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  over: { ...StyleSheet.absoluteFill, zIndex: layer.house },
  waits: { opacity: opacity.hidden },
});
