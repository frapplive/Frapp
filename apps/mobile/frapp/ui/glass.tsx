import {
  createContext,
  type ReactNode,
  type RefObject,
  useContext,
} from "react";
import {
  Platform,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { BlurView } from "expo-blur";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { color, glass } from "../theme";
import { useUi } from "./provider";

/**
 * How a piece of glass draws on this phone (#6446).
 *
 * - `system`: iOS 26's own glass (`expo-glass-effect`). It brings its own
 *   refraction, sheen and press response, so nothing is layered over it.
 * - `blur`: the tokens' recipe: a backdrop blur under the thin dark fill,
 *   the light edge and the sheen. An iPhone before iOS 26, a browser (CSS
 *   `backdrop-filter`), and Android once {@link ANDROID_GLASS_BLURS} is on.
 * - `tinted`: nothing blurs, so the fill is near solid, with the edge and
 *   the sheen. Android today.
 * - `solid`: an opaque floating surface and its line, nothing see-through.
 *   Whenever the member has Reduce Transparency on, on any phone.
 */
export type GlassMode = "system" | "blur" | "tinted" | "solid";

/**
 * Whether Android draws real blur under glass. One switch, waiting on the
 * device run in #3545: the blur there redraws its target every frame while
 * content moves, and only a real phone can say if that holds its frames.
 * Turning it on is this line and nothing else; {@link GlassBackdrop} already
 * gives the blur the target it needs.
 */
export const ANDROID_GLASS_BLURS = false;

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
export function useGlassMode(): GlassMode {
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
 * under it. `Screen` wraps its content in the target and hands it down here;
 * iOS and a browser blur whatever is behind and need none.
 */
export const GlassBackdrop = createContext<RefObject<View | null> | null>(null);

type GlassProps = {
  /** The shape: size, radius, position. The radius also clips the blur. */
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Forces a mode, for the gallery's side by side and for specs. */
  mode?: GlassMode;
};

/**
 * Glass, for chrome only: bars, headers' buttons, the tab bar (principle
 * 24). Anything that is read sits on a solid pane, and a menu, a sheet or a
 * dialog is solid too. This is the only component that draws with the glass
 * tokens.
 *
 * Children draw above the glass. The surface takes no touches of its own,
 * so a pressable child keeps its whole target.
 */
export function Glass({ style, children, mode }: GlassProps) {
  const resolved = useGlassMode();
  const backdrop = useContext(GlassBackdrop);
  const drawn = mode ?? resolved;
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
            {...(Platform.OS === "android" && backdrop
              ? {
                  blurTarget: backdrop,
                  blurMethod: "dimezisBlurViewSdk31Plus" as const,
                }
              : null)}
          />
          <View pointerEvents="none" style={styles.fill} />
        </>
      ) : null}
      {drawn === "blur" || drawn === "tinted" ? <Sheen /> : null}
      {children}
    </View>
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
  solid: { backgroundColor: color.float, borderColor: color.lineStrong },
});
