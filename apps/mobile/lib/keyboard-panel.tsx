import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  Easing,
  ReduceMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { curve, motion } from "@repo/theme/phone";

/**
 * A panel that stands where the keyboard does (#9544): the chat composer's
 * photo library. It is drawn by the `KeyboardPanelPlace` its screen is in, at
 * the screen's bottom and over everything else of it, the header included,
 * since it can be pulled up that far. The `atScreenBottom` area under it
 * (`KeyboardAvoidingArea`, `./keyboard.tsx`) and the area's foot rise by the
 * larger of the keyboard's height and the panel's (`seatHeight`): one value, so
 * swapping one for the other at the same height moves nothing.
 *
 * `shown` is how much of the panel is on screen and `rest` how tall it stands
 * when it is keyboard-high. Pulled past that, it covers what is over it and
 * the content stays where it was.
 *
 * Nothing here reaches the keyboard library, so it runs on both keyboard
 * paths, and in the web preview.
 */
export type PanelSeat = {
  shown: SharedValue<number>;
  rest: SharedValue<number>;
};

type Drawn = { node: ReactNode; covers: boolean };

type PanelHost = { seat: PanelSeat; draw: (panel: Drawn | null) => void };

const PanelContext = createContext<PanelHost | null>(null);

/** What the area and its foot rise by. */
export function seatHeight(
  keyboard: number,
  shown: number,
  rest: number,
): number {
  "worklet";
  return Math.max(keyboard, Math.min(shown, rest));
}

/** The share of the window a panel takes before any keyboard has shown. */
const FIRST_SHARE = 0.4;

/**
 * How tall the panel stands at rest: the keyboard's last height, so the bar
 * stays where the keyboard held it. Never under `least` (two rows of the
 * grid) and never over half the window.
 */
export function panelRestHeight({
  keyboard,
  windowHeight,
  least,
}: {
  keyboard: number;
  windowHeight: number;
  least: number;
}): number {
  const wanted = keyboard > 0 ? keyboard : FIRST_SHARE * windowHeight;
  return Math.round(Math.min(Math.max(wanted, least), windowHeight / 2));
}

/**
 * How a panel leaves once the keyboard has come to rest in its place: at
 * once where the keyboard is as tall, since nothing is seen to change, and
 * gliding down to a shorter one.
 */
export function panelLetsGo(keyboard: number, panel: number): "cut" | "glide" {
  return keyboard >= panel - 1 ? "cut" : "glide";
}

/** Where a panel moves to, on the overlay kit's curve. */
export function panelGlide(to: number, reduceMotion: boolean): number {
  "worklet";
  return withTiming(to, {
    duration: reduceMotion ? 0 : motion.context.duration,
    easing: Easing.bezier(...curve.settle),
    reduceMotion: ReduceMotion.Never,
  });
}

/** The keyboard's last full height, for the whole app. 0 before the first. */
let keyboardStood = 0;

export function noteKeyboardStood(height: number): void {
  if (height > 0) keyboardStood = height;
}

export function keyboardLastStood(): number {
  return keyboardStood;
}

/** Tests only. */
export function resetKeyboardStoodForTests(): void {
  keyboardStood = 0;
}

/**
 * A screen with a place for a panel. The content's view is always there, so a
 * panel coming or going never takes the field out of the tree. While the panel
 * covers the content a screen reader reaches only the panel.
 */
export function KeyboardPanelPlace({ children }: { children: ReactNode }) {
  const shown = useSharedValue(0);
  const rest = useSharedValue(0);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const host = useMemo(
    () => ({ seat: { shown, rest }, draw: setDrawn }),
    [shown, rest],
  );
  const covered = drawn?.covers === true;
  return (
    <PanelContext value={host}>
      <View
        collapsable={false}
        pointerEvents="box-none"
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? "no-hide-descendants" : "auto"}
        style={styles.content}
        testID="keyboard-panel-content"
      >
        {children}
      </View>
      {drawn ? (
        <View
          pointerEvents="box-none"
          style={styles.panel}
          testID="keyboard-panel"
        >
          {drawn.node}
        </View>
      ) : null}
    </PanelContext>
  );
}

/**
 * The seat of the place this is in. Outside one (Ask, which opens no panel) it
 * is a seat of its own that stays at 0.
 */
export function usePanelSeat(): PanelSeat {
  const host = useContext(PanelContext);
  const shown = useSharedValue(0);
  const rest = useSharedValue(0);
  const own = useMemo(() => ({ shown, rest }), [shown, rest]);
  return host?.seat ?? own;
}

/**
 * Draws `children` as the place's panel, from anywhere inside it. `covers`:
 * it is pulled up over the content. Outside a place (a spec that draws the
 * composer alone) it is drawn where it stands.
 */
export function KeyboardPanel({
  covers,
  children,
}: {
  covers: boolean;
  children: ReactNode;
}) {
  const host = useContext(PanelContext);
  const draw = host?.draw;
  useEffect(() => {
    draw?.({ node: children, covers });
  }, [draw, children, covers]);
  useEffect(() => () => draw?.(null), [draw]);
  return host ? null : <>{children}</>;
}

const styles = StyleSheet.create({
  content: { flex: 1 },
  panel: { ...StyleSheet.absoluteFill, zIndex: 1 },
});
