import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { JOIN_WORDS } from "@repo/validation";
import {
  color,
  curve,
  elevation,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
  timing,
} from "../../theme";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { useUi } from "../../ui/provider";

const SETTLE = Easing.bezier(...curve.settle);
/** How far the door swings, as web's `rotateY(-78deg)`. */
const SWUNG = -78;

/**
 * The front door, on the phone (`M-Join` 4; the "Jordan joining" lane of
 * `O-Paths`, 5): web's `front-door.tsx`. Close up, with your room lit
 * beside it. After a short beat (`timing.frontDoorBeat`) the door swings
 * open by itself and warm light floods the screen; Go inside skips the
 * wait. It shows once per person (`useFrontDoorPending`), never on a new
 * phone or in a second chapter: `onOpen` records the walk-through, and
 * `onInside` goes on to the chapter once the light has filled the screen.
 *
 * Reduce Motion shows the last frame still, the door open and the light
 * in, and the flow goes on after the same beat.
 */
export function FrontDoor({
  firstName,
  face,
  onOpen,
  onInside,
}: {
  firstName: string | null;
  face: { name: string | null; photo: string | null };
  /** The door opened: record it, once. */
  onOpen: () => void;
  /** The light has filled the screen: go to the chapter. */
  onInside: () => void;
}) {
  const insets = useSafeAreaInsets();
  const systemReduce = useReducedMotion();
  const reduced = useUi().reduceMotion || systemReduce;
  const [open, setOpen] = useState(false);
  const opened = useRef(false);
  const swing = useSharedValue(0);
  const light = useSharedValue(0);
  // The parent's callbacks live in refs so a parent re-render (the door
  // flag being written, the steps changing) never restarts the swing or
  // the timer.
  const onOpenRef = useRef(onOpen);
  const onInsideRef = useRef(onInside);
  useEffect(() => {
    onOpenRef.current = onOpen;
    onInsideRef.current = onInside;
  });

  const openDoor = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    setOpen(true);
    onOpenRef.current();
  }, []);

  // Opens by itself after the beat.
  useEffect(() => {
    const timer = setTimeout(openDoor, timing.frontDoorBeat);
    return () => clearTimeout(timer);
  }, [openDoor]);

  // The swing and the light, then inside.
  useEffect(() => {
    if (!open) return;
    if (reduced) {
      swing.value = 1;
      light.value = 1;
    } else {
      swing.value = withTiming(1, {
        duration: motion.signature.duration,
        easing: SETTLE,
      });
      light.value = withDelay(
        motion.context.duration,
        withTiming(1, { duration: motion.signature.duration, easing: SETTLE }),
      );
    }
    const wait = reduced
      ? timing.frontDoorBeat
      : motion.context.duration + motion.signature.duration;
    const timer = setTimeout(() => onInsideRef.current(), wait);
    return () => clearTimeout(timer);
  }, [open, reduced, swing, light]);

  const leafStyle = useAnimatedStyle(() => ({
    opacity: reduced && swing.value === 1 ? opacity.hidden : opacity.shown,
    transform: [
      { perspective: size.qrCode * 4 },
      { translateX: -size.photo / 2 },
      { rotateY: `${SWUNG * swing.value}deg` },
      { translateX: size.photo / 2 },
    ],
  }));
  const lightStyle = useAnimatedStyle(() => ({ opacity: light.value }));

  return (
    <View
      style={[
        styles.frame,
        { paddingTop: insets.top, paddingBottom: insets.bottom + space[4] },
      ]}
    >
      <Text accessibilityRole="header" style={styles.title}>
        {JOIN_WORDS.doorTitle(firstName)}
      </Text>
      <View
        style={styles.scene}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View
          style={styles.door}
          testID={open ? "front-door-open" : "front-door-shut"}
        >
          <Animated.View style={[styles.leaf, leafStyle]} />
        </View>
        <View style={styles.room}>
          <Face name={face.name} src={face.photo} size="large" />
        </View>
      </View>
      <View style={styles.foot}>
        <Button
          wide
          variant="main"
          label={JOIN_WORDS.goInside}
          pending={open}
          onPress={openDoor}
        />
      </View>
      <Animated.View
        pointerEvents="none"
        testID="front-door-light"
        style={[styles.light, lightStyle]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space[8],
    paddingHorizontal: size.screenInset,
    backgroundColor: color.ground,
    overflow: "hidden",
  },
  title: { ...text("display", "bold"), color: color.text, textAlign: "center" },
  scene: { flexDirection: "row", alignItems: "flex-end", gap: space[6] },
  door: {
    width: size.photo,
    height: size.qrCode,
    overflow: "hidden",
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: color.houseDoorEdge,
    backgroundColor: color.houseLitCore,
    ...elevation("doorGlow"),
  },
  leaf: {
    ...StyleSheet.absoluteFill,
    backgroundColor: color.houseDoorTop,
  },
  room: {
    width: size.photo,
    height: size.photo,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sheet,
    borderWidth: 1,
    borderColor: color.houseLitEdge,
    backgroundColor: color.houseLit,
    ...elevation("roomGlow"),
  },
  foot: { alignSelf: "stretch" },
  light: { ...StyleSheet.absoluteFill, backgroundColor: color.houseGlow },
});
