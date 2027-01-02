import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { gesture } from "@repo/theme/tokens";
import {
  UNZOOMED,
  fittedSize,
  settle,
  toggleZoom,
  zoomAbout,
  type Size,
  type ZoomState,
} from "./zoom-photo.model";
import { selectionHaptic } from "../haptics/haptics.phone";
import { motion } from "@repo/theme/phone";

export type { Size } from "./zoom-photo.model";

/**
 * How a photo in a viewer of photos is left: the viewer's own drag, which
 * the photo moves with, and what closes it.
 */
export type PhotoDismiss = {
  /** How far up or down the photo is dragged, in points. */
  drag: SharedValue<number>;
  onClose: () => void;
};

/**
 * A photo the member can zoom, on the phone: pinch up to `zoom.max`,
 * double-tap to `zoom.step` where they tapped and again to fit, and a drag
 * that looks around once zoomed. The one home of
 * those gestures, for Resources' photo (3C8) and every photo viewer's pages
 * (#8280).
 *
 * In a viewer (`dismiss`), a photo at its fitted size gives a sideways move
 * to the pager around it, and moves with an up or down drag: past
 * `gesture.dismiss` there is a tick, and letting go there, or flicking
 * faster than `gesture.fling`, closes the viewer; short of it the photo
 * springs back, as iOS Photos and WhatsApp close theirs. `onTap` and
 * `onLongPress` are a single tap (once a double-tap has been ruled out) and
 * a long press, where the viewer has a use for them.
 *
 * `natural` is the photo's own size once it loads, so a zoomed photo stops
 * at its own edges rather than the stage's. `active` false fits it: a page
 * the pager has moved off. `inScroll` is one of several on a screen that
 * scrolls (a file's pages): fitted, a drag is left to the screen.
 *
 * `zooms` false is a viewer's page that has touches of its own (a video
 * under its player's controls): only the drag that closes is left, and a
 * tap, a pinch and a long press are the page's.
 */
export function ZoomPhoto({
  natural,
  active = true,
  zooms = true,
  inScroll = false,
  dismiss,
  onTap,
  onLongPress,
  onZoomedChange,
  children,
}: {
  natural: Size | null;
  active?: boolean;
  zooms?: boolean;
  inScroll?: boolean;
  dismiss?: PhotoDismiss;
  onTap?: () => void;
  onLongPress?: (pageX: number, pageY: number) => void;
  /** Told when it goes from fitted to zoomed and back. */
  onZoomedChange?: (zoomed: boolean) => void;
  children: ReactNode;
}) {
  const scale = useSharedValue(UNZOOMED.scale);
  const x = useSharedValue(UNZOOMED.x);
  const y = useSharedValue(UNZOOMED.y);
  const stageWidth = useSharedValue(0);
  const stageHeight = useSharedValue(0);
  const naturalWidth = useSharedValue(0);
  const naturalHeight = useSharedValue(0);
  // Whether the drag is past the point that closes, so the tick comes once
  // each way across it.
  const past = useSharedValue(false);
  const zoomedNow = useSharedValue(false);
  // The same, on this side: the pan is built again when it changes. A page
  // the pager moves off is fitted, so it forgets it was zoomed.
  const [zoomedHere, setZoomed] = useState(false);
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (!active) setZoomed(false);
  }
  const zoomed = active && zoomedHere;
  const duration = motion.standard.duration;
  const changed = useCallback(
    (next: boolean) => {
      setZoomed(next);
      onZoomedChange?.(next);
    },
    [onZoomedChange],
  );

  useEffect(() => {
    naturalWidth.set(natural?.width ?? 0);
    naturalHeight.set(natural?.height ?? 0);
  }, [natural, naturalWidth, naturalHeight]);

  useEffect(() => {
    if (active) return;
    scale.set(UNZOOMED.scale);
    x.set(UNZOOMED.x);
    y.set(UNZOOMED.y);
    zoomedNow.set(false);
  }, [active, scale, x, y, zoomedNow]);

  const drag = dismiss?.drag;
  const onClose = dismiss?.onClose;
  const gestures = useMemo(() => {
    function tell(next: ZoomState) {
      "worklet";
      const zoomed = next.scale > 1;
      if (zoomed === zoomedNow.get()) return;
      zoomedNow.set(zoomed);
      scheduleOnRN(changed, zoomed);
    }
    function apply(next: ZoomState, animate: boolean) {
      "worklet";
      if (animate) {
        scale.set(withTiming(next.scale, { duration }));
        x.set(withTiming(next.x, { duration }));
        y.set(withTiming(next.y, { duration }));
      } else {
        scale.set(next.scale);
        x.set(next.x);
        y.set(next.y);
      }
      tell(next);
    }
    function current(): ZoomState {
      "worklet";
      return { scale: scale.get(), x: x.get(), y: y.get() };
    }
    function stage(): Size {
      "worklet";
      return { width: stageWidth.get(), height: stageHeight.get() };
    }
    function content(): Size {
      "worklet";
      return fittedSize(
        { width: naturalWidth.get(), height: naturalHeight.get() },
        stage(),
      );
    }
    function rest() {
      "worklet";
      apply(settle(current(), stage(), content()), true);
    }

    // Focal points arrive from the stage's top left; the arithmetic wants
    // them from its centre.
    const pinch = Gesture.Pinch()
      .onChange((event) => {
        apply(
          zoomAbout(
            current(),
            event.scaleChange,
            event.focalX - stageWidth.get() / 2,
            event.focalY - stageHeight.get() / 2,
          ),
          false,
        );
      })
      .onEnd(rest);

    const pan = Gesture.Pan()
      .averageTouches(true)
      .enabled(zoomed || !inScroll);
    // Fitted in a viewer, a sideways move is the pager's, and only an up
    // or down one is this photo's. Zoomed, every move looks around.
    if (drag && !zoomed) {
      pan
        .activeOffsetY([-gesture.drag, gesture.drag])
        .failOffsetX([-gesture.drag, gesture.drag]);
    }
    pan
      .onChange((event) => {
        if (scale.get() > 1) {
          x.set(x.get() + event.changeX);
          y.set(y.get() + event.changeY);
          return;
        }
        if (!drag) return;
        drag.set(drag.get() + event.changeY);
        const beyond = Math.abs(drag.get()) > gesture.dismiss;
        if (beyond !== past.get()) {
          past.set(beyond);
          scheduleOnRN(selectionHaptic);
        }
      })
      .onEnd((event) => {
        if (scale.get() > 1 || !drag) {
          rest();
          // A pinch that began mid-drag: the drag goes back, not the close.
          if (drag) drag.set(withTiming(0, { duration }));
          past.set(false);
          return;
        }
        // Only a flick on the way out closes; one back towards the middle
        // is the member changing their mind.
        const away = event.velocityY * drag.get() > 0;
        const closes =
          past.get() || (away && Math.abs(event.velocityY) > gesture.fling);
        past.set(false);
        if (closes && onClose) scheduleOnRN(onClose);
        else drag.set(withTiming(0, { duration }));
      });

    if (!zooms) return pan;

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((event, success) => {
        if (!success) return;
        apply(
          toggleZoom(
            current(),
            event.x - stageWidth.get() / 2,
            event.y - stageHeight.get() / 2,
            stage(),
            content(),
          ),
          true,
        );
      });

    const taps = onTap
      ? Gesture.Exclusive(
          doubleTap,
          Gesture.Tap().onEnd((_event, success) => {
            if (success) scheduleOnRN(onTap);
          }),
        )
      : doubleTap;
    const moves = Gesture.Simultaneous(pinch, pan);
    return onLongPress
      ? Gesture.Race(
          taps,
          Gesture.LongPress().onStart((event) => {
            scheduleOnRN(onLongPress, event.absoluteX, event.absoluteY);
          }),
          moves,
        )
      : Gesture.Race(taps, moves);
  }, [
    duration,
    scale,
    x,
    y,
    stageWidth,
    stageHeight,
    naturalWidth,
    naturalHeight,
    past,
    zoomedNow,
    zoomed,
    zooms,
    inScroll,
    changed,
    drag,
    onClose,
    onTap,
    onLongPress,
  ]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: drag ? drag.get() : 0 },
      { translateX: x.get() },
      { translateY: y.get() },
      { scale: scale.get() },
    ],
  }));

  return (
    <GestureDetector gesture={gestures}>
      <View
        collapsable={false}
        style={styles.stage}
        onLayout={(event) => {
          stageWidth.set(event.nativeEvent.layout.width);
          stageHeight.set(event.nativeEvent.layout.height);
        }}
      >
        <Animated.View style={[styles.fill, zoomStyle]}>
          {children}
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: "hidden" },
  fill: { flex: 1 },
});
