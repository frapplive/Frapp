import {
  type ComponentType,
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
  useMemo,
  useState,
} from "react";
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
import { BlurTargetView, BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { color, glass } from "@repo/theme/phone";
import { useUi } from "../around/around.phone";

/**
 * How a piece of glass draws on this phone (#6446).
 *
 * - `system`: iOS 26's own glass (`expo-glass-effect`). It brings its own
 *   refraction, sheen and press response, so nothing is layered over it.
 * - `blur`: the tokens' recipe: a backdrop blur under the thin dark fill,
 *   the light edge and the sheen. An iPhone before iOS 26, a browser (CSS
 *   `backdrop-filter`), and Android while {@link ANDROID_GLASS_BLURS} is on,
 *   wherever the glass has a target to blur ({@link GlassBackdrop}).
 * - `tinted`: nothing blurs, so the fill is near solid, with the edge and
 *   the sheen. Android with the switch off, and Android glass with no
 *   target (the bar, which floats over every tab's screen).
 * - `solid`: an opaque floating surface and its line, nothing see-through.
 *   Whenever the member has Reduce Transparency on, on any phone.
 */
export type GlassMode = "system" | "blur" | "tinted" | "solid";

/**
 * Whether Android draws real blur under glass. On since 2026-12-13 (Paul's
 * pick on #7834: Android's glass was 92% solid grey). The blur redraws its
 * target every frame while content moves, so the device run in #3545 still
 * says whether a low-end phone holds its frames; turning it off again is
 * this line. `Screen` and `ConversationFrame` give the blur its target
 * ({@link GlassBackdrop}).
 */
const ANDROID_GLASS_BLURS = true;

export function resolveGlassMode({
  os,
  reduceTransparency,
  systemGlass,
  androidBlurs,
}: {
  os: string;
  reduceTransparency: boolean;
  systemGlass: boolean;
  androidBlurs: boolean;
}): GlassMode {
  if (reduceTransparency) return "solid";
  if (os === "ios") return systemGlass ? "system" : "blur";
  if (os === "android") return androidBlurs ? "blur" : "tinted";
  return "blur";
}

function systemGlassAvailable(): boolean {
  try {
    return Platform.OS === "ios" && isLiquidGlassAvailable();
  } catch {
    return false;
  }
}

/** The mode glass draws in here, following Reduce Transparency live. */
function useGlassMode(): GlassMode {
  const { reduceTransparency } = useUi();
  return resolveGlassMode({
    os: Platform.OS,
    reduceTransparency,
    systemGlass: systemGlassAvailable(),
    androidBlurs: ANDROID_GLASS_BLURS,
  });
}

/**
 * What glass blurs on Android: the view holding the content that scrolls
 * under it. `Screen` and a conversation wrap their content in the target and
 * hand it down here to the chrome outside it; inside the target the value is
 * `null`, since a blur can't sit in what it blurs. iOS and a browser blur
 * whatever is behind and need none.
 */
export const GlassBackdrop = createContext<RefObject<View | null> | null>(null);

type GlassProps = {
  /** The shape: size, radius, position. The radius also clips the blur. */
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /**
   * Forces a mode, for the gallery's side by side and for specs. On Android
   * a forced blur still needs a target and Android 12, so the gallery's
   * blur sample draws tinted there.
   */
  mode?: GlassMode;
};

/**
 * Glass, for chrome only: bars, headers' buttons, the bar at the foot.
 * Anything that is read sits on a solid pane, and a menu, a sheet or a
 * dialog is solid too. This is the only component that draws with the glass
 * tokens.
 *
 * Children draw above the glass. The surface takes no touches of its own,
 * so a pressable child keeps its whole target.
 */
export function Glass({ style, children, mode }: GlassProps) {
  const resolved = useGlassMode();
  const backdrop = useContext(GlassBackdrop);
  // Android blurs only a target it is given, and never one it sits inside
  // (the blur would draw itself), and only from Android 12 (API 31), where
  // expo-blur's method blurs at all: below it, or without a target, its
  // glass is tinted, near solid, rather than see-through and sharp.
  const asked = mode ?? resolved;
  const drawn =
    asked === "blur" && Platform.OS === "android" && !androidCanBlur(backdrop)
      ? "tinted"
      : asked;
  const flat = StyleSheet.flatten(style) ?? {};
  const corner = typeof flat.borderRadius === "number" ? flat.borderRadius : 0;
  return (
    <View
      style={[
        styles.frame,
        drawn === "solid" && styles.solid,
        drawn === "tinted" && styles.tinted,
        style,
      ]}
      testID="glass"
    >
      {drawn === "system" ? (
        <GlassView
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { borderRadius: corner }]}
          glassEffectStyle="regular"
          colorScheme="dark"
          tintColor={glass.fillSystem}
        />
      ) : null}
      {drawn === "blur" ? (
        <>
          <BlurView
            pointerEvents="none"
            style={StyleSheet.absoluteFill}
            tint="dark"
            // expo-blur's intensity is 0 to 100; twice the recipe's radius
            // is what the phone has measured against it since 2026-11-05.
            intensity={glass.blur * 2}
            {...androidBlurProps(backdrop)}
          />
          <View pointerEvents="none" style={styles.fill} />
        </>
      ) : null}
      {drawn === "blur" || drawn === "tinted" ? <Sheen /> : null}
      {children}
    </View>
  );
}

/** What an Android blur needs to draw: its target, and the method that blurs it. */
function androidBlurProps(backdrop: RefObject<View | null> | null) {
  return Platform.OS === "android" && backdrop
    ? {
        blurTarget: backdrop,
        blurMethod: "dimezisBlurViewSdk31Plus" as const,
      }
    : null;
}

/**
 * The edge's blur, as layers: how far each reaches from the screen's edge,
 * as a share of the part that thins, and how strong it is (expo-blur's
 * intensity). Each ends at a straight line, so what matters is how much the
 * blur changes across it: a jump of twice or more slices a letter or an
 * emoji in two (seen 2026-12-22, with five layers), so they are many and
 * each adds a little. The last is the full blur, which no message rests
 * under: behind the clock, soft; around and under the composer, as strong
 * as the composer's own glass (#8185).
 */
const EDGE_THINS = [
  { reach: 1, intensity: 1 },
  { reach: 0.9, intensity: 2 },
  { reach: 0.8, intensity: 2.8 },
  { reach: 0.7, intensity: 3.4 },
  { reach: 0.6, intensity: 4.4 },
  { reach: 0.5, intensity: 6.5 },
  { reach: 0.4, intensity: 11 },
];
const HEADER_LAYERS = [...EDGE_THINS, { reach: 0.28, intensity: 20 }];
const FOOT_LAYERS = [...EDGE_THINS, { reach: 0.28, intensity: glass.blur * 2 }];

/**
 * How strong a layer reads with the ones under it. On iOS and in a browser
 * a layer also blurs those, and blurs add up as the root of their squares;
 * Android blurs only the messages, so there the top layer over a spot is
 * the one that shows, and has to be this strong by itself.
 */
const together = (layers: typeof EDGE_THINS, index: number) =>
  Math.hypot(...layers.slice(0, index + 1).map((layer) => layer.intensity));

/**
 * The ground's tint over the edge, as `[how far, how much]` over the part
 * that thins. Under the clock it dims the messages as they go, so the clock
 * reads over them and they are still part readable by the end of the header;
 * under the composer, which is glass of its own, it only quiets them. With
 * no blur it has to hide them by itself; with Reduce Transparency on, under
 * the whole header.
 */
const EDGE_TINT = {
  top: [
    [0, 0.82],
    [0.4, 0.7],
    [0.65, 0.46],
    [0.85, 0.18],
    [1, 0],
  ],
  bottom: [
    [0, 0.5],
    [0.4, 0.43],
    [0.65, 0.28],
    [0.85, 0.11],
    [1, 0],
  ],
  plain: [
    [0, 0.96],
    [0.45, 0.94],
    [0.7, 0.8],
    [0.87, 0.4],
    [1, 0],
  ],
  solid: [
    [0, 1],
    [0.87, 1],
    [1, 0],
  ],
} as const;

/**
 * The soft blur under a page's name (#7834): strongest at the screen's
 * top, under the clock, thinning all the way down the header and gone at
 * `height`, as Messages, Slack and Telegram fade what scrolls under theirs.
 * Without it the messages read sharp behind the clock and through the
 * glass, which is mostly clear.
 *
 * It thins over its whole height, never full strength to a line and then
 * out: that drew a band with a hard edge under the header (Paul,
 * 2026-12-22). expo-blur can't fade one blur out (that takes a mask view, a
 * native module the installed builds lack), so it is faint layers of
 * falling reach (`EDGE_THINS`) under a tint of the ground (`EDGE_TINT`).
 * Like glass on Android, it blurs the target it is given
 * (`GlassBackdrop`), from outside it.
 *
 * `side` "bottom" draws the same blur mirrored, from the screen's foot up
 * under the composer (#8185; Paul, 2026-12-17: the messages read sharp
 * around and under the box, as no other app lets them). The foot is as tall
 * as the box, so there it thins over its last part only (`thins`): over the
 * whole of it, the messages would read sharp beside the box again.
 */
export function EdgeBlur({
  height,
  thins = height,
  side = "top",
}: {
  /** From the screen's edge to where the blur is gone. */
  height: number;
  /** How much of that, from where it is gone, it thins over: all of it. */
  thins?: number;
  side?: "top" | "bottom";
}) {
  const mode = useGlassMode();
  const backdrop = useContext(GlassBackdrop);
  const blurs =
    (mode === "system" || mode === "blur") &&
    (Platform.OS !== "android" || androidCanBlur(backdrop));
  const tint =
    mode === "solid"
      ? EDGE_TINT.solid
      : blurs
        ? EDGE_TINT[side]
        : EDGE_TINT.plain;
  const layers = side === "top" ? HEADER_LAYERS : FOOT_LAYERS;
  // A share of the part that thins, in points from the screen's edge.
  const over = Math.min(thins, height);
  const reaches = (share: number) => height - over * (1 - share);
  // Measured from the edge it hangs off: the top, or the foot.
  const from = side === "top" ? "top" : "bottom";
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.edge,
        side === "top" ? styles.edgeTop : styles.edgeBottom,
        { height },
      ]}
      testID={side === "top" ? "edge-blur" : "edge-blur-bottom"}
    >
      {blurs
        ? layers.map(({ reach, intensity }, index) => {
            // Past the part that thins only the full blur runs on to the
            // screen's edge: the foot is tall over the keyboard, and each
            // layer there costs a blur of all of it.
            const last = index === layers.length - 1;
            const start = last ? 0 : height - over;
            return (
              <BlurView
                key={reach}
                pointerEvents="none"
                tint="dark"
                intensity={
                  Platform.OS === "android"
                    ? together(layers, index)
                    : intensity
                }
                {...androidBlurProps(backdrop)}
                style={[
                  styles.edgeLayer,
                  { [from]: start, height: reaches(reach) - start },
                ]}
              />
            );
          })
        : null}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient
            id={`frapp-edge-tint-${side}`}
            x1="0"
            y1={side === "top" ? "0" : "1"}
            x2="0"
            y2={side === "top" ? "1" : "0"}
          >
            {tint.map(([far, much]) => (
              <Stop
                key={far}
                offset={String(height > 0 ? reaches(far) / height : far)}
                stopColor={color.ground}
                stopOpacity={much}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect
          width="100%"
          height="100%"
          fill={`url(#frapp-edge-tint-${side})`}
        />
      </Svg>
    </View>
  );
}

/**
 * expo-blur's target view, which takes a callback ref as any native view
 * does, though its type names only a ref object.
 */
const Target = BlurTargetView as unknown as ComponentType<
  ViewProps & { ref?: (view: View | null) => void }
>;

/** The Android release from which expo-blur's `dimezisBlurViewSdk31Plus` blurs. */
const ANDROID_BLUR_API = 31;

function androidCanBlur(backdrop: RefObject<View | null> | null): boolean {
  return (
    backdrop !== null &&
    typeof Platform.Version === "number" &&
    Platform.Version >= ANDROID_BLUR_API
  );
}

/**
 * The blur target for a screen's chrome on Android (#7834): `onTarget` is the
 * ref of the content's `BlurTarget`; hand `backdrop` to the chrome outside it
 * (`GlassBackdrop`). The backdrop is offered only once the target is
 * mounted, and as a new object then, so a blur drawn before it (a header
 * that comes first in the tree) picks its target up: expo-blur reads a
 * target when the ref object changes, never when only its `current` does.
 */
export function useBlurTarget() {
  const blurs = Platform.OS === "android" && ANDROID_GLASS_BLURS;
  const [view, setView] = useState<View | null>(null);
  const backdrop = useMemo<RefObject<View | null> | null>(
    () => (blurs && view ? { current: view } : null),
    [blurs, view],
  );
  return { blurs, onTarget: setView, backdrop };
}

/**
 * What the chrome blurs on Android: the content under it, wrapped in the
 * target `useBlurTarget` names. Glass inside it gets no backdrop, since a
 * blur can't sit in what it blurs, so it is tinted. Anywhere else this is
 * just its children, in a view with `style`.
 *
 * Where the content is clear, the blur shows the window behind the app, so
 * `app.json` gives Android's window the ground's colour: the system's own is
 * white in light mode, and drew a pale strip under the composer (#9558).
 */
export function BlurTarget({
  blurs,
  onTarget,
  style,
  children,
}: {
  /** `useBlurTarget`'s: whether this phone blurs, and the target's ref. */
  blurs: boolean;
  onTarget: (view: View | null) => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  if (!blurs) return <View style={style}>{children}</View>;
  return (
    <Target ref={onTarget} style={style}>
      <GlassBackdrop value={null}>{children}</GlassBackdrop>
    </Target>
  );
}

/** The sheen: light across the top, gone by the recipe's stop. */
function Sheen() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="frapp-glass-sheen" x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={glass.sheenTint}
              stopOpacity={glass.sheenOpacity}
            />
            <Stop
              offset={String(glass.sheenStop)}
              stopColor={glass.sheenTint}
              stopOpacity={0}
            />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#frapp-glass-sheen)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: glass.edge,
  },
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: glass.fill,
  },
  tinted: { backgroundColor: glass.fillSolid },
  // Over what it blurs, as the chrome it sits under is (`zIndex` 1 among
  // the screen's own layers).
  edge: { position: "absolute", left: 0, right: 0, zIndex: 1 },
  edgeTop: { top: 0 },
  edgeBottom: { bottom: 0 },
  edgeLayer: { position: "absolute", left: 0, right: 0 },
  solid: { backgroundColor: color.float, borderColor: color.lineStrong },
});
