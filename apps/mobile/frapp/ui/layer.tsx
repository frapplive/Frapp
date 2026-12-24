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
import {
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { CONTROL_WORDS } from "@repo/validation";
import { color, glass, motion, opacity } from "../theme";
import { BehindPage, useInFront } from "./in-front";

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
type Entry = {
  node: ReactNode;
  passive: boolean;
  dim?: () => void;
  /** The dim under it stays sharp (`Layer`'s `sharp`). */
  sharp: boolean;
  /** Another screen covers the one that opened it, so it isn't drawn. */
  away: boolean;
};

type Layers = {
  put: (id: string, entry: Entry) => void;
  drop: (id: string) => void;
};

const LayerContext = createContext<Layers | null>(null);

/**
 * True inside what a layer draws. A header there (a photo viewer's) draws
 * no status marks: `over` already shows them above every layer, and a mark
 * pressed there would open its screen under the layer, the case `over`
 * takes no touches for.
 */
export const InLayer = createContext(false);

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
  plainDim = false,
}: {
  children: ReactNode;
  over?: ReactNode;
  /** Draw the dim without blur: the member asked for less transparency. */
  plainDim?: boolean;
}) {
  // Insertion order is drawing order: the layer opened last is on top.
  const [layers, setLayers] = useState<ReadonlyMap<string, Entry>>(
    () => new Map(),
  );
  const api = useMemo<Layers>(
    () => ({
      put: (id, entry) =>
        setLayers((before) => {
          const next = new Map(before);
          next.set(id, entry);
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
  const taken = entries.some(([, entry]) => takesScreen(entry));
  // One dim, under the top layer that asks for one: two sheets, or a sheet
  // and its "Discard your changes?", darken the screen once, and a swap from
  // one sheet to the next keeps the dim where it is instead of fading it out
  // and in again (#8192). Its key moves it, never remounts it.
  let dimmed = -1;
  entries.forEach(([, entry], index) => {
    if (entry.dim && !entry.away) dimmed = index;
  });
  const dim = dimmed === -1 ? undefined : entries[dimmed]![1].dim;
  const sharp = plainDim || (dimmed !== -1 && entries[dimmed]![1].sharp);
  return (
    <LayerContext value={api}>
      <View style={styles.fill}>
        {/* While a layer is up, a screen reader can't reach what is under
            it: `accessibilityViewIsModal` hides only a view's own siblings,
            and Android has no such flag at all. */}
        <View
          style={styles.fill}
          // What it switches decides whether Android and iOS give it a view
          // of its own, so without this the screen's views would move between
          // parents each time a layer opens or closes (#8629).
          collapsable={false}
          accessibilityElementsHidden={taken}
          importantForAccessibility={taken ? "no-hide-descendants" : "auto"}
          testID="layer-host-screen"
        >
          {children}
        </View>
        {entries.flatMap(([id, entry], index) => {
          // Under another layer that takes the screen: hidden from a screen
          // reader, as the screen is.
          const hidden =
            entry.away ||
            entries.slice(index + 1).some(([, above]) => takesScreen(above));
          const layer = (
            <View
              key={id}
              style={[styles.layer, entry.away && styles.away]}
              collapsable={false}
              pointerEvents={entry.away ? "none" : "box-none"}
              accessibilityElementsHidden={hidden}
              importantForAccessibility={
                hidden ? "no-hide-descendants" : "auto"
              }
              testID={entry.passive ? "passive-layer" : "layer"}
            >
              <BehindPage value={entry.away}>
                <InLayer value>{entry.node}</InLayer>
              </BehindPage>
            </View>
          );
          // The dim goes under its layer, and from a screen reader with it.
          return index === dimmed && dim
            ? [
                <Dim key="dim" onPress={dim} hidden={hidden} sharp={sharp} />,
                layer,
              ]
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

/** Whether a layer takes the screen under it over: a toast doesn't. */
const takesScreen = (entry: Entry) => !entry.passive && !entry.away;

/**
 * The host's one dim: a tap on it is a tap outside the top layer. On an
 * iPhone it softens the screen under it too (`glass.scrimBlur`, web's dim
 * since #6446), so what floats over it reads as lifted off it (Paul,
 * 2026-12-18). Android draws blur only into a target it is handed
 * (`ui/glass.tsx`), and the host has none, so its dim stays plain; so does
 * anyone's with Reduce Transparency on, and the dim under a layer that
 * keeps what is above it readable (`sharp`).
 */
function Dim({
  onPress,
  hidden = false,
  sharp = false,
}: {
  onPress: () => void;
  /** Under a layer that takes the screen (a menu over a sheet). */
  hidden?: boolean;
  sharp?: boolean;
}) {
  const blurs = Platform.OS === "ios" && !sharp;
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
 * layer answers first, and the screen under it doesn't go back.
 *
 * It belongs to the screen that opened it. While another screen covers that
 * one (a tapped notification's, a link's), it isn't drawn and answers
 * nothing, and it comes back as it was when its screen does (#9064).
 *
 * `passive` is for something that only shows and never takes the screen: a
 * control's word, a toast. A screen reader still reaches the screen under
 * it, and it must leave touches outside itself alone.
 *
 * `onOutside` asks for the host's dim under the layer (a sheet, a dialog),
 * and is what a tap on it does. The host draws one dim, under the top layer
 * that asks, so a layer never draws its own. `sharp` keeps that dim from
 * blurring, for a layer whose point is what stays readable above it (a
 * message's press-and-hold sheet, which keeps the message in view).
 */
export function Layer({
  children,
  onBack,
  onOutside,
  passive = false,
  sharp = false,
}: {
  children: ReactNode;
  onBack?: () => void;
  onOutside?: () => void;
  passive?: boolean;
  sharp?: boolean;
}) {
  const host = useContext(LayerContext);
  const id = useId();
  const away = !useInFront();
  useEffect(() => {
    host?.put(id, { node: children, passive, dim: onOutside, sharp, away });
  }, [host, id, children, passive, onOutside, sharp, away]);
  // What was typed in keeps its words, but not the keyboard.
  const wasAway = useRef(away);
  useEffect(() => {
    if (away && !wasAway.current && !passive) Keyboard.dismiss();
    wasAway.current = away;
  }, [away, passive]);
  useEffect(() => () => host?.drop(id), [host, id]);
  // One subscription for the layer's life, reading the latest `onBack`.
  // Android calls the handler registered last first, so the layer opened
  // last answers; re-subscribing whenever a caller's inline `onClose`
  // changed identity would move a lower layer's handler above the top one's.
  // For the same reason a covered layer passes the press on rather than
  // leaving the queue.
  const back = useRef(onBack);
  useEffect(() => {
    back.current = away ? undefined : onBack;
  }, [onBack, away]);
  const answersBack = onBack !== undefined;
  useEffect(() => {
    if (!answersBack) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (!back.current) return false;
        back.current();
        return true;
      },
    );
    return () => subscription.remove();
  }, [answersBack]);
  // No host (a component drawn outside the provider, as a spec may): in place.
  return host ? null : (
    <>
      {onOutside ? <Dim onPress={onOutside} sharp={sharp} /> : null}
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  layer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  // Clear, not `display: "none"`: that lays it out at no size, and a pager in
  // it would come back on its first page.
  away: { opacity: opacity.hidden },
  dim: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  scrim: { backgroundColor: color.scrim },
});
