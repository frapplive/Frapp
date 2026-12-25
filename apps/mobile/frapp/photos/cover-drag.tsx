import { useEffect, useMemo, useRef, useState } from "react";
import {
  type AccessibilityActionEvent,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import type { AlbumPhoto, CoverFocus } from "@repo/hooks";
import {
  coverDragAxis,
  coverFocusAfterDrag,
  coverRoom,
} from "@repo/hooks/album-look";
import { PHOTOS_COPY } from "@repo/validation";
import {
  color,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { usePosterSize } from "../ui/poster";
import { useScrollLock } from "../ui/screen";
import { Symbol } from "../ui/symbol";
import { AlbumImage } from "./photo-square";

/** How far a screen reader's step moves the cover, of all it can move. */
const STEP = 10;

const STEP_ACTIONS = [{ name: "increment" }, { name: "decrement" }];

type Size = { width: number; height: number };

/**
 * A photo about to be the album's cover, dragged to the part of it to hold
 * in view (Paul, 2026-12-25: "Cover photo and such"), as Notion's and
 * Facebook's covers are repositioned: it fills the poster and slides under
 * the finger the one way it runs past it, and the page holds still. `onMoved`
 * is told where it rests. A photo that fits the poster has nothing to drag.
 */
export function CoverDrag({
  photo,
  focus,
  onMoved,
}: {
  photo: AlbumPhoto;
  /** Where it is held as it comes up. */
  focus: CoverFocus;
  onMoved: (focus: CoverFocus) => void;
}) {
  const lockScroll = useScrollLock();
  useEffect(() => {
    lockScroll(true);
    return () => lockScroll(false);
  }, [lockScroll]);
  // An older photo's size is known once it has loaded.
  const [loaded, setLoaded] = useState<Size | null>(null);
  const natural =
    photo.width && photo.height
      ? { width: photo.width, height: photo.height }
      : loaded;
  if (natural) {
    return (
      <Draggable
        photo={photo}
        natural={natural}
        focus={focus}
        onMoved={onMoved}
      />
    );
  }
  return (
    <AlbumImage
      image={photo}
      cacheId={photo.id}
      focus={focus}
      full
      onNaturalSize={(width, height) => setLoaded({ width, height })}
    />
  );
}

function Draggable({
  photo,
  natural,
  focus,
  onMoved,
}: {
  photo: AlbumPhoto;
  natural: Size;
  focus: CoverFocus;
  onMoved: (focus: CoverFocus) => void;
}) {
  const frame = usePosterSize();
  const room = coverRoom(natural, frame);
  const axis = coverDragAxis(room);
  const across = room.width;
  const down = room.height;
  // Where the photo is slid to, which the finger moves on every frame. The
  // focus it stands for is worked out once it rests.
  const at = useSharedValue({
    x: (-across * focus.x) / 100,
    y: (-down * focus.y) / 100,
  });
  const from = useSharedValue({ x: 0, y: 0 });
  const held = useSharedValue(0);
  const resting = useRef(focus);

  const moveTo = (next: CoverFocus) => {
    resting.current = next;
    onMoved(next);
  };
  const dropped = useRef<(moved: { x: number; y: number }) => void>(() => {});
  useEffect(() => {
    dropped.current = (moved) =>
      moveTo(coverFocusAfterDrag({ from: resting.current, moved, room }));
  });
  const pan = useMemo(() => {
    const drop = (x: number, y: number) => dropped.current({ x, y });
    return Gesture.Pan()
      .minDistance(0)
      .onBegin(() => {
        from.set(at.get());
        held.set(withTiming(1, { duration: motion.micro.duration }));
      })
      .onUpdate((event) => {
        const start = from.get();
        at.set({
          x: Math.min(0, Math.max(-across, start.x + event.translationX)),
          y: Math.min(0, Math.max(-down, start.y + event.translationY)),
        });
      })
      .onFinalize(() => {
        held.set(withTiming(0, { duration: motion.standard.duration }));
        const start = from.get();
        const end = at.get();
        runOnJS(drop)(end.x - start.x, end.y - start.y);
      });
  }, [across, down, at, from, held]);

  const slid = useAnimatedStyle(() => ({
    transform: [{ translateX: at.get().x }, { translateY: at.get().y }],
  }));

  function step(event: AccessibilityActionEvent) {
    if (!axis) return;
    const by = event.nativeEvent.actionName === "increment" ? STEP : -STEP;
    const next = {
      ...resting.current,
      [axis]: Math.min(100, Math.max(0, resting.current[axis] + by)),
    };
    at.set({ x: (-across * next.x) / 100, y: (-down * next.y) / 100 });
    moveTo(next);
  }

  return (
    <GestureDetector gesture={pan}>
      <View
        style={styles.frame}
        testID="cover-drag"
        accessible
        accessibilityRole={axis ? "adjustable" : "image"}
        accessibilityLabel={axis ? PHOTOS_COPY.dragCover : undefined}
        accessibilityValue={
          axis ? { min: 0, max: 100, now: Math.round(focus[axis]) } : undefined
        }
        accessibilityActions={axis ? STEP_ACTIONS : undefined}
        onAccessibilityAction={axis ? step : undefined}
      >
        <Animated.View
          style={[
            { width: frame.width + across, height: frame.height + down },
            slid,
          ]}
        >
          <AlbumImage image={photo} cacheId={photo.id} full />
        </Animated.View>
        {axis ? <DragPill axis={axis} held={held} /> : null}
      </View>
    </GestureDetector>
  );
}

/** "Drag to move", with the way it moves. It is out of the way of the finger. */
function DragPill({
  axis,
  held,
}: {
  axis: "x" | "y";
  held: SharedValue<number>;
}) {
  const fades = useAnimatedStyle(() => ({
    opacity: opacity.shown - held.get(),
  }));
  return (
    <Animated.View pointerEvents="none" style={[styles.over, fades]}>
      <View style={styles.pill}>
        <Symbol name={axis === "x" ? "dragAcross" : "dragUpDown"} />
        <Text style={styles.words}>{PHOTOS_COPY.dragCover}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  // In the middle of what the name leaves clear.
  over: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: size.touch,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    height: size.touch,
    paddingHorizontal: space[4.5],
    borderRadius: radius.full,
    backgroundColor: color.scrim,
  },
  words: { ...text("label", "semibold"), color: color.text },
});
