import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { BackHandler, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { CONTROL_WORDS } from "@repo/validation";
import { color, curve, glass, motion } from "../theme";
import { useUi } from "./provider";

/**
 * Where the new Frapp draws what floats over a screen: a sheet, a menu, a
 * dialog (#6446).
 *
 * React Native's `Modal` is its own native window, which draws over the
 * app's update prompt, so the app bans it
 * (`spec/ui/mobile/patterns.md` § Overlays), and the current app's overlay
 * layer is legacy the new tree may not import. So the new tree has its own:
 * {@link LayerHost} sits inside the provider, above every new screen and its
 * tab bar, and a {@link Layer} anywhere below hands it something to draw
 * there. What a layer draws gets the provider's context (the chapter's
 * colour, the accessibility settings), not the context of the screen that
 * opened it.
 */
type Entry = { node: ReactNode; passive: boolean; dim?: () => void };

type Layers = {
  put: (
    id: string,
    node: ReactNode,
    passive: boolean,
    dim?: () => void,
  ) => void;
  drop: (id: string) => void;
};

const LayerContext = createContext<Layers | null>(null);

/**
 * `over` is what stays over everything, an open sheet, menu or dialog
 * included: the connection and recording pills. It is drawn after every
 * layer and never hidden from a screen reader, so a member with a sheet open
 * still sees, and still hears, that the phone is offline or recording. It
 * takes no touches outside what it draws, and none at all while a layer
 * takes the screen: a pill over a menu's top rows would steal their taps,
 * and the recording pill would open the minutes over a sheet still open
 * underneath, whose back handler then answers Android's back there.
 */
export function LayerHost({
  children,
  over,
}: {
  children: ReactNode;
  over?: ReactNode;
}) {
  // Insertion order is drawing order: the layer opened last is on top.
  const [layers, setLayers] = useState<ReadonlyMap<string, Entry>>(
    () => new Map(),
  );
  const api = useMemo<Layers>(
    () => ({
      put: (id, node, passive, dim) =>
        setLayers((before) => {
          const next = new Map(before);
          next.set(id, { node, passive, dim });
          return next;
        }),
      drop: (id) =>
        setLayers((before) => {
          if (!before.has(id)) return before;
          const next = new Map(before);
          next.delete(id);
          return next;
        }),
    }),
    [],
  );
  const entries = [...layers];
  // A passive layer (a word shown over a control, a toast) takes nothing
  // over: the screen under it stays reachable and pressable.
  const taken = entries.some(([, entry]) => !entry.passive);
  // One dim, under the top layer that asks for one: two sheets, or a sheet
  // and its "Discard your changes?", darken the screen once, and a swap from
  // one sheet to the next keeps the dim where it is instead of fading it out
  // and in again (#8192). Its key moves it, never remounts it.
  let dimmed = -1;
  entries.forEach(([, entry], index) => {
    if (entry.dim) dimmed = index;
  });
  const dim = dimmed === -1 ? undefined : entries[dimmed]![1].dim;
  return (
    <LayerContext value={api}>
      <View style={styles.fill}>
        {/* While a layer is up, a screen reader can't reach what is under
            it: `accessibilityViewIsModal` hides only a view's own siblings,
            and Android has no such flag at all. */}
        <View
          style={styles.fill}
          accessibilityElementsHidden={taken}
          importantForAccessibility={taken ? "no-hide-descendants" : "auto"}
          testID="layer-host-screen"
        >
          {children}
        </View>
        {entries.flatMap(([id, entry], index) => {
          // Under another layer that takes the screen: hidden from a screen
          // reader, as the screen is.
          const under = entries
            .slice(index + 1)
            .some(([, above]) => !above.passive);
          const layer = (
            <View
              key={id}
              style={styles.layer}
              pointerEvents="box-none"
              accessibilityElementsHidden={under}
              importantForAccessibility={under ? "no-hide-descendants" : "auto"}
              testID={entry.passive ? "passive-layer" : "layer"}
            >
              {entry.node}
            </View>
          );
          // The dim goes under its layer, and from a screen reader with it.
          return index === dimmed && dim
            ? [<Dim key="dim" onPress={dim} hidden={under} />, layer]
            : [layer];
        })}
        {over ? (
          <View
            style={styles.layer}
            pointerEvents={taken ? "none" : "box-none"}
            testID="over"
          >
            {over}
          </View>
        ) : null}
      </View>
    </LayerContext>
  );
}

/**
 * The host's one dim: a tap on it is a tap outside the top layer. On an
 * iPhone it softens the screen under it too (`glass.scrimBlur`, web's dim
 * since #6446), so what floats over it reads as lifted off it (Paul,
 * 2026-12-18). Android draws blur only into a target it is handed
 * (`ui/glass.tsx`), and the host has none, so its dim stays plain; so does
 * anyone's with Reduce Transparency on.
 */
function Dim({
  onPress,
  hidden = false,
}: {
  onPress: () => void;
  /** Under a layer that takes the screen (a menu over a sheet). */
  hidden?: boolean;
}) {
  const { reduceTransparency } = useUi();
  const blurs = Platform.OS === "ios" && !reduceTransparency;
  return (
    <Animated.View
      style={styles.dim}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? "no-hide-descendants" : "auto"}
      entering={FadeIn.duration(motion.standard.duration)}
      exiting={FadeOut.duration(motion.standard.duration)}
      testID="layer-dim"
    >
      {blurs ? (
        <BlurView
          style={StyleSheet.absoluteFill}
          tint="dark"
          // expo-blur's intensity is 0 to 100; twice the radius, as glass.
          intensity={glass.scrimBlur * 2}
          testID="layer-dim-blur"
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, styles.scrim]} />
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={CONTROL_WORDS.close}
        onPress={onPress}
      />
    </Animated.View>
  );
}

/**
 * Draws `children` over the whole screen, in the host. `onBack` is what
 * Android's back button does while the layer is up (close it): the top
 * layer answers first, and the screen under it doesn't go back (P7.1).
 *
 * `passive` is for something that only shows and never takes the screen: a
 * control's word, a toast. A screen reader still reaches the screen under
 * it, and it must leave touches outside itself alone.
 *
 * `onOutside` asks for the host's dim under the layer (a sheet, a dialog),
 * and is what a tap on it does. The host draws one dim, under the top layer
 * that asks, so a layer never draws its own.
 */
export function Layer({
  children,
  onBack,
  onOutside,
  passive = false,
}: {
  children: ReactNode;
  onBack?: () => void;
  onOutside?: () => void;
  passive?: boolean;
}) {
  const host = useContext(LayerContext);
  const id = useId();
  useEffect(() => {
    host?.put(id, children, passive, onOutside);
  }, [host, id, children, passive, onOutside]);
  useEffect(() => () => host?.drop(id), [host, id]);
  // One subscription for the layer's life, reading the latest `onBack`.
  // Android calls the handler registered last first, so the layer opened
  // last answers; re-subscribing whenever a caller's inline `onClose`
  // changed identity would move a lower layer's handler above the top one's.
  const back = useRef(onBack);
  useEffect(() => {
    back.current = onBack;
  }, [onBack]);
  const answersBack = onBack !== undefined;
  useEffect(() => {
    if (!answersBack) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        back.current?.();
        return true;
      },
    );
    return () => subscription.remove();
  }, [answersBack]);
  // No host (a component drawn outside the provider, as a spec may): in place.
  return host ? null : (
    <>
      {onOutside ? <Dim onPress={onOutside} /> : null}
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  layer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  dim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrim: { backgroundColor: color.scrim },
});

/** How far under its size a menu or a bubble starts before it grows. */
const GROW_FROM = 0.92;

/**
 * How a menu or a bubble opens: once it is `ready` (placed, measured) it
 * grows out of the control it came from, with a small settle past its size
 * (`curve.pop`), fading in as it does. Its view sets `transformOrigin` to
 * the corner nearest the control. Reduce Motion fades it in place instead
 * (Paul, 2026-12-18).
 */
export function useGrow(ready: boolean) {
  const { reduceMotion } = useUi();
  const shown = useSharedValue(0);
  useEffect(() => {
    // Closed, or not placed yet: small and clear, ready to grow next time.
    if (!ready) {
      shown.set(0);
      return;
    }
    shown.set(
      withTiming(1, {
        duration: reduceMotion
          ? motion.micro.duration
          : motion.standard.duration,
        easing: reduceMotion ? undefined : Easing.bezier(...curve.pop),
        reduceMotion: ReduceMotion.Never,
      }),
    );
  }, [ready, reduceMotion, shown]);
  return useAnimatedStyle(() => {
    const grown = shown.get();
    // The curve passes 1 on its way to rest; the fade never does.
    const opacity = Math.min(1, grown * 2);
    return reduceMotion
      ? { opacity }
      : {
          opacity,
          transform: [{ scale: GROW_FROM + (1 - GROW_FROM) * grown }],
        };
  });
}
