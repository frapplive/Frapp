import { color, layer, motion } from "@repo/theme/phone";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { AccessibilityInfo, type LayoutChangeEvent } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useUi } from "../around/around.phone";
import { pressHaptic, selectionHaptic } from "../haptics/haptics.phone";
import { useScrollLock } from "../scroll-lock/scroll-lock.phone";
import { dropIndex, type RowBox, rowShift } from "./drag-list.model";

/**
 * Drag to reorder a list. A finger on a row's grip lifts it, with a tap you
 * can feel, the rows it passes slide out of its way, and letting go drops it.
 * The screen holds still while a row is held.
 */
export function useDragList({
  keys,
  enabled,
  onMove,
}: {
  /** Each row's own, in the order they are drawn. */
  keys: readonly string[];
  enabled: boolean;
  /** A drop onto another row's place. Answers where it landed, in words. */
  onMove: (from: number, to: number) => string;
}) {
  const lockScroll = useScrollLock();
  const count = keys.length;
  // Read on the thread the phone draws with.
  const boxes = useSharedValue<RowBox[]>([]);
  const heldIndex = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const held = useRef(false);
  const settle = useCallback(() => {
    heldIndex.set(-1);
    dragY.set(0);
  }, [heldIndex, dragY]);
  // The held row's offset goes back to nothing only once the list has redrawn
  // in its new order, so it doesn't flash at its old place first.
  const resetPending = useRef(false);
  const order = keys.join("|");
  useLayoutEffect(() => {
    if (!resetPending.current) return;
    resetPending.current = false;
    settle();
  }, [order, settle]);

  // The grips went (the meeting started, a write is out) under a held row,
  // or the list went: give the screen its scrolling back.
  useEffect(() => {
    if (enabled || !held.current) return;
    held.current = false;
    lockScroll(false);
    settle();
  }, [enabled, lockScroll, settle]);
  useEffect(
    () => () => {
      if (held.current) lockScroll(false);
    },
    [lockScroll],
  );

  const onLift = useCallback(() => {
    pressHaptic();
    held.current = true;
    lockScroll(true);
  }, [lockScroll]);
  const onDrop = useCallback(
    (from: number, to: number) => {
      held.current = false;
      lockScroll(false);
      if (to === from || from >= count || to >= count) return settle();
      resetPending.current = true;
      const said = onMove(from, to);
      // A drop the list refuses (a parent onto its own sub-item) leaves the
      // order as it was, so no redraw lets the held row go, and it says nothing.
      requestAnimationFrame(() => {
        if (resetPending.current) {
          resetPending.current = false;
          settle();
          return;
        }
        selectionHaptic();
        AccessibilityInfo.announceForAccessibility(said);
      });
    },
    [count, onMove, lockScroll, settle],
  );
  const measure = useCallback(
    (index: number, box: RowBox) => {
      const next = boxes.get().slice(0, count);
      next[index] = box;
      boxes.set(next);
    },
    [boxes, count],
  );

  return { boxes, heldIndex, dragY, enabled, onLift, onDrop, measure };
}

/** One row of it: the gesture its grip takes, and how it moves. */
export function useDragRow(
  {
    boxes,
    heldIndex,
    dragY,
    enabled,
    onLift,
    onDrop,
    measure,
  }: ReturnType<typeof useDragList>,
  index: number,
  /** It has a grip. */
  movable: boolean,
) {
  const { reduceMotion } = useUi();
  const slide = reduceMotion ? 0 : motion.micro.duration;
  const style = useAnimatedStyle(() => {
    const held = heldIndex.get();
    if (held === index) {
      return {
        transform: [{ translateY: dragY.get() }],
        zIndex: layer.sticky,
        backgroundColor: color.held,
      };
    }
    const shift =
      held >= 0
        ? rowShift(
            boxes.get(),
            held,
            dropIndex(boxes.get(), held, dragY.get()),
            index,
          )
        : 0;
    return {
      transform: [
        { translateY: held >= 0 ? withTiming(shift, { duration: slide }) : 0 },
      ],
      zIndex: 0,
      // The group's own surface: a row at rest is drawn on it.
      backgroundColor: color.pane,
    };
  });
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .enabled(movable && enabled)
        .onBegin(() => {
          heldIndex.set(index);
          dragY.set(0);
          scheduleOnRN(onLift);
        })
        .onUpdate((event) => {
          dragY.set(event.translationY);
        })
        .onFinalize(() => {
          const to = dropIndex(boxes.get(), index, dragY.get());
          scheduleOnRN(onDrop, index, to);
        }),
    [index, movable, enabled, boxes, heldIndex, dragY, onLift, onDrop],
  );
  const onLayout = ({ nativeEvent: { layout } }: LayoutChangeEvent) =>
    measure(index, { y: layout.y, h: layout.height });
  return { style, pan, onLayout };
}
