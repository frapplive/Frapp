import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
} from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  type PanGesture,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  type ExitAnimationsValues,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { curve, lifted, motion, radius, size, space } from "@repo/theme/phone";
import { KeyboardAvoidingArea, useKeyboardRoom } from "@/lib/keyboard";
import { useFloatingBarBottom } from "./bar-foot";
import { swapIn, useFade } from "./bar-move";
import { useOverPage } from "./in-front";
import { Layer } from "./layer";
import { useUi } from "./provider";

/** How far down a drag must go, or how fast, before letting go closes it. */
const CLOSE_DISTANCE = size.barRow;
const CLOSE_VELOCITY = 900;

type BarGrownProps = {
  /** What it is, for a screen reader. */
  label?: string;
  /** How tall the bar was, which it grows from and goes back to. */
  from: number;
  /**
   * `fit` is as tall as what is in it, up to a little under the clock.
   * `tall` stands there whatever is in it, for a list that fills it. `short`
   * leaves what was pressed in view above it (`SHORT_SHARE`).
   */
  height?: "fit" | "tall" | "short";
  /** It gets no shorter for now: what is in it is being searched. */
  holds?: boolean;
  /** Android's back and a screen reader's escape. */
  onBack: () => void;
  /** The page it was over is gone. */
  onGone: () => void;
  /** A tap outside it. */
  onOutside: () => void;
  /** What is in a `BarPull`, dragged down far enough. */
  onDragged?: () => void;
  /** Closing it asks first, so a drag that would close it comes back up. */
  asks?: boolean;
  /** A question, which a screen reader says at once. */
  alert?: boolean;
  /** `Layer`'s. */
  sharp?: boolean;
  stays?: boolean;
  /** The body, then the row that stands where the bar did (`BarRow`). */
  children: ReactNode;
  testID: string;
};

/** A `short` one's share of the screen: about where a keyboard reaches. */
export const SHORT_SHARE = 0.37;

/**
 * The bar grown open (#9140, #9165): the one shape everything someone picks
 * from, fills in or answers comes up in. It stands where the bar does, starts
 * as tall as the bar was and grows to what is in it, so what is pressed next
 * is under the thumb that opened it. It rides on the keyboard, and is solid,
 * as everything that is read is.
 *
 * One never opens on top of another: the second takes the first one's place,
 * growing or shrinking from its height, and the first is back as it was when
 * the second is done.
 */
export function BarGrown({
  label,
  from,
  height: stands = "fit",
  holds = false,
  onBack,
  onGone,
  onOutside,
  onDragged,
  asks = false,
  alert = false,
  sharp,
  stays,
  children,
  testID,
}: BarGrownProps) {
  const { reduceMotion } = useUi();
  const insets = useSafeAreaInsets();
  const { height: screen } = useWindowDimensions();
  const foot = useFloatingBarBottom();
  const { up } = useKeyboardRoom();
  const over = insets.top + space[6];
  const under = up ? space[2] : foot;
  // The room there is, less the keyboard's as it comes up.
  const [dock, setDock] = useState(screen);
  const room = Math.max(size.barRow, dock - over - under);
  const [natural, setNatural] = useState<number | null>(null);
  const tall = natural ?? from;
  const { covered, start } = useOneGrown(from, tall, useOverPage(stays).away);
  const height = useDerivedValue(() =>
    withTiming(natural ?? start, {
      duration: reduceMotion ? 0 : motion.context.duration,
      easing: Easing.bezier(...curve.settle),
      reduceMotion: ReduceMotion.Never,
    }),
  );
  // With no growing to see it by, it fades in.
  const shows = useFade(covered ? 0 : 1, reduceMotion ? 0 : 1);
  const dragged = useSharedValue(0);
  const frame = useAnimatedStyle(() => ({
    height: height.get(),
    opacity: shows.get(),
    transform: [{ translateY: dragged.get() }],
  }));
  const shrink = (values: ExitAnimationsValues) => {
    "worklet";
    const to = (value: number) =>
      withTiming(value, {
        duration: motion.standard.duration,
        reduceMotion: ReduceMotion.Never,
      });
    return {
      initialValues: { opacity: 1, height: values.currentHeight },
      animations: reduceMotion
        ? { opacity: to(0) }
        : { opacity: to(0), height: to(start) },
    };
  };
  const drag = Gesture.Pan()
    .enabled(onDragged !== undefined)
    .onChange((event) => {
      dragged.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      const far =
        event.translationY > CLOSE_DISTANCE || event.velocityY > CLOSE_VELOCITY;
      if (far && onDragged) runOnJS(onDragged)();
      const back = withTiming(0, {
        duration: motion.standard.duration,
        reduceMotion: ReduceMotion.Never,
      });
      // Going, it goes from where it was let go. One its owner keeps open
      // after all comes back up once it would have been gone.
      dragged.set(
        far && !asks ? withDelay(motion.context.duration, back) : back,
      );
    });
  return (
    <Layer
      onBack={onBack}
      onGone={onGone}
      onOutside={onOutside}
      sharp={sharp}
      stays={stays}
    >
      <KeyboardAvoidingArea style={styles.fill} pointerEvents="box-none">
        <View
          style={[styles.dock, { paddingTop: over, paddingBottom: under }]}
          pointerEvents="box-none"
          testID={`${testID}-dock`}
          onLayout={(event: LayoutChangeEvent) =>
            setDock(event.nativeEvent.layout.height)
          }
        >
          <Animated.View
            style={[styles.panel, { maxHeight: room }, frame]}
            exiting={shrink}
            pointerEvents={covered ? "none" : "auto"}
            accessibilityRole={alert ? "alert" : undefined}
            accessibilityViewIsModal
            accessibilityLabel={label}
            onAccessibilityEscape={onBack}
            testID={testID}
          >
            <View
              // Laid out at its own height from the start, against the foot:
              // the panel growing over it uncovers it from the bar up.
              style={[
                styles.content,
                { maxHeight: room },
                holds &&
                  natural !== null && { minHeight: Math.min(natural, room) },
                stands === "tall" && { height: room },
                stands === "short" && { height: screen * SHORT_SHARE },
              ]}
              testID={`${testID}-inside`}
              onLayout={(event: LayoutChangeEvent) =>
                setNatural(event.nativeEvent.layout.height)
              }
            >
              <Animated.View
                style={styles.inside}
                entering={swapIn.delay(motion.micro.duration)}
              >
                <PullGesture value={drag}>{children}</PullGesture>
              </Animated.View>
            </View>
          </Animated.View>
        </View>
      </KeyboardAvoidingArea>
    </Layer>
  );
}

const PullGesture = createContext<PanGesture | null>(null);

/**
 * What a drag down pulls the panel by: a sheet's title, a question's words.
 * `still` while what is in it has to scroll instead.
 */
export function BarPull({
  still = false,
  children,
  testID,
}: {
  still?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const drag = useContext(PullGesture);
  const pulled = (
    <View collapsable={false} testID={testID}>
      {children}
    </View>
  );
  return drag && !still ? (
    <GestureDetector gesture={drag}>{pulled}</GestureDetector>
  ) : (
    pulled
  );
}

/** One open panel: `away` while another page covers the one it came up over. */
type Grown = { id: string; tall: number; away: boolean };

/** What is grown open now, the one opened last at the end. */
let grown: readonly Grown[] = [];
/** The one that is seen: the last whose page is in front. */
const onTop = () => grown.findLast((one) => !one.away);
const listeners = new Set<() => void>();
const tell = (next: typeof grown) => {
  grown = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Whether another one has taken this one's place, and how tall what this one
 * grew out of was: the one it covered, or the bar.
 */
function useOneGrown(from: number, tall: number, away: boolean) {
  const id = useId();
  const [start] = useState(() => onTop()?.tall ?? from);
  useEffect(() => {
    const now = { id, tall, away };
    tell(
      grown.some((one) => one.id === id)
        ? grown.map((one) => (one.id === id ? now : one))
        : [...grown, now],
    );
  }, [id, tall, away]);
  useEffect(() => () => tell(grown.filter((one) => one.id !== id)), [id]);
  const top = useSyncExternalStore(subscribe, () => onTop()?.id);
  return {
    // One that is away isn't drawn at all, and is back as it was left.
    covered:
      !away &&
      top !== undefined &&
      top !== id &&
      grown.some((one) => one.id === id),
    start,
  };
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  dock: {
    flex: 1,
    justifyContent: "flex-end",
    paddingHorizontal: size.screenInset,
  },
  panel: {
    ...lifted("onDim"),
    borderRadius: radius.drop,
    overflow: "hidden",
  },
  content: { position: "absolute", left: 0, right: 0, bottom: 0 },
  inside: { flexShrink: 1, minHeight: 0, flexGrow: 1 },
});
