import { useCallback, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type View as ViewRef,
  type ViewStyle,
} from "react-native";
import { BlurTargetView, BlurView } from "expo-blur";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import Animated, {
  scrollTo,
  useAnimatedRef,
  useFrameCallback,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import {
  color,
  faceTint,
  glass,
  opacity,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { touchReach } from "@repo/ui/phone/touch";

/**
 * The glass test (#3545, for #6444): can this phone blur what scrolls under
 * the new Frapp's glass bars without dropping frames?
 *
 * Today Android draws glass as a near-solid fill, because `expo-blur` there
 * blurs only inside a `BlurTargetView` and redraws it every frame while the
 * content moves. Whether that is smooth enough is a question for a real
 * phone, not a simulator, so this screen measures it: it scrolls a long list
 * under a glass header and a glass bar on its own, once with the solid fill
 * and once with the blur, and counts frames on the UI thread while it does.
 * The numbers stay on screen and can be copied.
 *
 * A developer's screen: Profile's gear lists it, and its route opens it, only
 * on a build for development (`TestScreenGate`, #8191). Deleted once #3545 has its answer
 * and the Glass primitive (#6446) draws whichever mode won.
 */

type Mode = "solid" | "blur";

type Result = {
  mode: Mode;
  framesPerSecond: number;
  frames: number;
  /** Frames that took longer than two 60-a-second frames: a hitch you can see. */
  slowFrames: number;
  worstMilliseconds: number;
};

const ROW_COUNT = 240;
/** How long each mode scrolls for, and how fast, in points a second. */
const RUN_MILLISECONDS = 8000;
const POINTS_PER_SECOND = 900;
/** Two frames at 60 a second. Longer than this is a visible hitch. */
const SLOW_FRAME_MILLISECONDS = 34;
/** Time for a mode's first frames to settle before counting starts. */
const SETTLE_MILLISECONDS = 600;

const ROWS = Array.from({ length: ROW_COUNT }, (_, index) => index);

export function GlassTest() {
  const router = useRouter();
  const target = useRef<ViewRef | null>(null);
  const list = useAnimatedRef<Animated.ScrollView>();
  const [mode, setMode] = useState<Mode>("solid");
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [copied, setCopied] = useState(false);

  const counting = useSharedValue(false);
  const offset = useSharedValue(0);
  const frames = useSharedValue(0);
  const slowFrames = useSharedValue(0);
  const worst = useSharedValue(0);
  const elapsed = useSharedValue(0);

  // The queue of modes still to measure in this run; a ref, because the
  // frame callback's finish handler reads it long after the press.
  const queue = useRef<Mode[]>([]);

  const begin = useCallback(
    (next: Mode) => {
      setMode(next);
      setTimeout(() => {
        offset.set(0);
        frames.set(0);
        slowFrames.set(0);
        worst.set(0);
        elapsed.set(0);
        counting.set(true);
      }, SETTLE_MILLISECONDS);
    },
    [counting, elapsed, frames, offset, slowFrames, worst],
  );

  const finish = useCallback(
    (
      counted: number,
      slow: number,
      worstFrame: number,
      milliseconds: number,
    ) => {
      const measured = queue.current.shift();
      if (!measured) return;
      setResults((before) => [
        ...before,
        {
          mode: measured,
          frames: counted,
          slowFrames: slow,
          worstMilliseconds: Math.round(worstFrame),
          framesPerSecond: Math.round((counted / milliseconds) * 1000),
        },
      ]);
      const next = queue.current[0];
      if (next) begin(next);
      else setRunning(false);
    },
    [begin],
  );

  useFrameCallback((frame) => {
    if (!counting.get()) return;
    const step = frame.timeSincePreviousFrame ?? 0;
    if (step <= 0) return;
    const counted = frames.get() + 1;
    const milliseconds = elapsed.get() + step;
    const slow = slowFrames.get() + (step > SLOW_FRAME_MILLISECONDS ? 1 : 0);
    const worstFrame = Math.max(worst.get(), step);
    const y = offset.get() + (POINTS_PER_SECOND * step) / 1000;
    frames.set(counted);
    elapsed.set(milliseconds);
    slowFrames.set(slow);
    worst.set(worstFrame);
    offset.set(y);
    scrollTo(list, 0, y, false);
    if (milliseconds >= RUN_MILLISECONDS) {
      counting.set(false);
      scheduleOnRN(finish, counted, slow, worstFrame, milliseconds);
    }
  });

  const run = () => {
    setResults([]);
    setCopied(false);
    setRunning(true);
    queue.current = ["solid", "blur"];
    begin("solid");
  };

  const summary = results.map(describe).join("\n");

  return (
    <View style={styles.screen}>
      <BlurTargetView ref={target} style={styles.fill}>
        <Animated.ScrollView
          ref={list}
          scrollEnabled={!running}
          contentContainerStyle={styles.content}
        >
          {ROWS.map((index) => {
            const tint = faceTint[index % faceTint.length]!;
            return (
              <View key={index} style={styles.row}>
                <View style={[styles.face, { backgroundColor: tint.fill }]}>
                  <Text style={[styles.faceText, { color: tint.text }]}>
                    {index + 1}
                  </Text>
                </View>
                <View style={styles.fill}>
                  <Text style={styles.rowTitle}>Line {index + 1}</Text>
                  <Text style={styles.rowMeta}>
                    Colour and text for the glass to blur
                  </Text>
                </View>
              </View>
            );
          })}
        </Animated.ScrollView>
      </BlurTargetView>

      <GlassBar mode={mode} target={target} style={styles.header}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          hitSlop={touchReach(text("label", "semibold").lineHeight ?? 0)}
          disabled={running}
        >
          <Text style={styles.link}>Back</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">
          Glass test
        </Text>
        <Text style={styles.modeLabel}>
          {mode === "blur" ? "Blur" : "Solid"}
        </Text>
      </GlassBar>

      <GlassBar mode={mode} target={target} style={styles.bar}>
        {results.length === 2 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              // A failed copy leaves the button as it was; the numbers
              // stay on screen and can be read out or selected.
              Clipboard.setStringAsync(summary).then(
                () => setCopied(true),
                () => undefined,
              );
            }}
            style={styles.quietButton}
          >
            <Text style={styles.quietButtonText}>
              {copied ? "Copied" : "Copy the results"}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: running }}
          disabled={running}
          onPress={run}
          style={[styles.mainButton, running && styles.mainButtonOff]}
        >
          <Text style={styles.mainButtonText}>
            {running ? "Measuring" : "Run the test"}
          </Text>
        </Pressable>
      </GlassBar>

      {results.length > 0 ? (
        <View style={styles.results} pointerEvents="none">
          {results.map((result) => (
            <Text key={result.mode} style={styles.resultLine} selectable>
              {describe(result)}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function describe(result: Result): string {
  const name = result.mode === "blur" ? "Blur" : "Solid";
  return `${name}: ${result.framesPerSecond} frames a second, ${result.slowFrames} slow of ${result.frames}, slowest ${result.worstMilliseconds} milliseconds (${Platform.OS} ${String(Platform.Version)})`;
}

/**
 * One glass bar in either mode. `solid` is what ships today on Android: the
 * near-solid fill and the edge. `blur` is the recipe: a backdrop blur of the
 * list under the thin fill.
 */
function GlassBar({
  mode,
  target,
  style,
  children,
}: {
  mode: Mode;
  target: React.RefObject<ViewRef | null>;
  style: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[styles.glass, mode === "solid" ? styles.glassSolid : null, style]}
    >
      {mode === "blur" ? (
        <>
          <BlurView
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            tint="dark"
            intensity={glass.blur * 2}
            blurTarget={target}
            blurMethod="dimezisBlurViewSdk31Plus"
          />
          <View pointerEvents="none" style={styles.glassFill} />
        </>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  content: {
    paddingTop: size.paneHeader + space[3],
    paddingBottom: size.floatingBar + space[10],
    paddingHorizontal: size.screenInset,
    gap: space[2],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.rowLarge,
    paddingHorizontal: space[3.5],
    borderRadius: radius.group,
    backgroundColor: color.pane,
  },
  face: {
    width: size.faceMedium,
    height: size.faceMedium,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  faceText: { ...text("small", "bold") },
  rowTitle: { ...text("bodyLarge", "semibold"), color: color.text },
  rowMeta: { ...text("meta"), color: color.textMuted },

  glass: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    overflow: "hidden",
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.edge,
  },
  glassSolid: { backgroundColor: glass.fillSolid },
  glassFill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: glass.fill,
  },
  header: {
    top: space[2],
    height: size.controlLarge,
    paddingHorizontal: space[4],
    justifyContent: "space-between",
  },
  headerTitle: { ...text("body", "semibold"), color: color.text },
  link: { ...text("label", "semibold"), color: color.text },
  modeLabel: { ...text("label"), color: color.textMuted },
  bar: {
    bottom: space[3],
    height: size.floatingBar,
    paddingHorizontal: space[2.5],
    justifyContent: "flex-end",
  },
  mainButton: {
    height: size.controlLarge,
    paddingHorizontal: space[5],
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.mainButton,
  },
  mainButtonOff: { opacity: opacity.disabled },
  mainButtonText: { ...text("label", "bold"), color: color.onMainButton },
  quietButton: {
    height: size.controlLarge,
    paddingHorizontal: space[4],
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.controlEdge,
  },
  quietButtonText: { ...text("label", "semibold"), color: color.text },
  results: {
    position: "absolute",
    left: size.screenInset,
    right: size.screenInset,
    bottom: size.floatingBar + space[5],
    gap: space[1],
    padding: space[3.5],
    borderRadius: radius.group,
    backgroundColor: color.raised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.lineStrong,
  },
  resultLine: { ...text("meta"), color: color.text },
});
