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
import { BackHandler, StyleSheet, View } from "react-native";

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
type Entry = { node: ReactNode; passive: boolean };

type Layers = {
  put: (id: string, node: ReactNode, passive: boolean) => void;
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
      put: (id, node, passive) =>
        setLayers((before) => {
          const next = new Map(before);
          next.set(id, { node, passive });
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
        {entries.map(([id, entry], index) => {
          // Under another layer that takes the screen: hidden from a screen
          // reader, as the screen is.
          const under = entries
            .slice(index + 1)
            .some(([, above]) => !above.passive);
          return (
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
 * Draws `children` over the whole screen, in the host. `onBack` is what
 * Android's back button does while the layer is up (close it): the top
 * layer answers first, and the screen under it doesn't go back (P7.1).
 *
 * `passive` is for something that only shows and never takes the screen: a
 * control's word, a toast. A screen reader still reaches the screen under
 * it, and it must leave touches outside itself alone.
 */
export function Layer({
  children,
  onBack,
  passive = false,
}: {
  children: ReactNode;
  onBack?: () => void;
  passive?: boolean;
}) {
  const host = useContext(LayerContext);
  const id = useId();
  useEffect(() => {
    host?.put(id, children, passive);
  }, [host, id, children, passive]);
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
  return host ? null : <>{children}</>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  layer: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
});
