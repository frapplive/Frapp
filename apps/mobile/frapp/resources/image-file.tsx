import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { RESOURCES_WORDS } from "@repo/hooks";
import {
  UNZOOMED,
  fittedSize,
  settle,
  toggleZoom,
  zoomAbout,
  type Size,
  type ZoomState,
} from "@/lib/chat/image-zoom";
import { motion, size } from "../theme";
import { ErrorCard } from "../ui/states";

/**
 * A photo opened from Resources on the phone (3C8, #7300; R4Phones2): drawn
 * natively, never in the WebView, with the chat viewer's pinch, pan and
 * double-tap (`lib/chat/image-zoom.ts`). An `<Image>` decodes the bytes or
 * fails; the file is never loaded as a page (`chapter-docs.md` § Two links).
 *
 * A photo that can't load says so, with Try again (`onRetry`, which fetches
 * fresh links and starts the photo over).
 */
export function ImageFile({
  url,
  title,
  onRetry,
}: {
  url: string;
  title: string;
  onRetry: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const scale = useSharedValue(UNZOOMED.scale);
  const x = useSharedValue(UNZOOMED.x);
  const y = useSharedValue(UNZOOMED.y);
  const stageWidth = useSharedValue(0);
  const stageHeight = useSharedValue(0);
  const naturalWidth = useSharedValue(0);
  const naturalHeight = useSharedValue(0);
  const duration = motion.standard.duration;

  const gesture = useMemo(() => {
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

    // One finger pans only a zoomed photo; there is no pager to give way to.
    const pan = Gesture.Pan()
      .averageTouches(true)
      .onChange((event) => {
        if (scale.get() <= 1) return;
        x.set(x.get() + event.changeX);
        y.set(y.get() + event.changeY);
      })
      .onEnd(rest);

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

    return Gesture.Race(doubleTap, Gesture.Simultaneous(pinch, pan));
  }, [duration, scale, x, y, stageWidth, stageHeight, naturalWidth, naturalHeight]);

  const zoomStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: x.get() },
      { translateY: y.get() },
      { scale: scale.get() },
    ],
  }));

  if (failed) {
    return (
      <View style={styles.inset}>
        <ErrorCard
          title={RESOURCES_WORDS.cantShowFile}
          body={RESOURCES_WORDS.fileDidntArrive}
          onRetry={onRetry}
        />
      </View>
    );
  }

  return (
    <GestureDetector gesture={gesture}>
      <View
        collapsable={false}
        style={styles.stage}
        onLayout={(event) => {
          stageWidth.set(event.nativeEvent.layout.width);
          stageHeight.set(event.nativeEvent.layout.height);
        }}
      >
        <Animated.View style={[styles.fill, zoomStyle]}>
          <Image
            source={{ uri: url }}
            contentFit="contain"
            // A signed link changes every hour: nothing to reuse from disk.
            cachePolicy="memory"
            accessibilityLabel={title}
            accessibilityIgnoresInvertColors
            style={styles.fill}
            onLoad={(event) => {
              naturalWidth.set(event.source.width);
              naturalHeight.set(event.source.height);
            }}
            onError={() => setFailed(true)}
          />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1, overflow: "hidden" },
  fill: { flex: 1 },
  inset: { paddingHorizontal: size.screenInset, paddingTop: size.screenInset },
});
