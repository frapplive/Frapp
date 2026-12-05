import { StyleSheet, View } from "react-native";
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { color, wash } from "../theme";

/**
 * Where each of the wash's three blobs sits, left, middle, right, as the
 * phone boards place them: centre and reach, in fractions of the wash's box.
 * A blob is a radial fade, which is what a blurred circle looks like, drawn
 * without a blur the phone would have to compute.
 */
const BLOBS = [
  { cx: "14%", cy: "2%", r: "62%" },
  { cx: "58%", cy: "18%", r: "46%" },
  { cx: "104%", cy: "22%", r: "52%" },
] as const;

/**
 * How much of the ground is over the wash at its very top, before the fade
 * takes it the rest of the way down. A floor, so quiet text drawn straight
 * on the wash (a header's chevron, a section's title) clears 4.5:1 even
 * where the colour is strongest: without it `textMuted` measured 4.32:1 at
 * the top (#6679). `contrast-pairs.ts` measures the wash with this.
 */
export const WASH_FADE_FLOOR = 0.06;

/**
 * Frapp's colour wash: the field of colour at the top of a screen, behind
 * the glass chrome, fading out downwards into the ground. Only this
 * component draws with the wash tokens. It takes no touches and reads as
 * nothing to a screen reader.
 */
export function Wash() {
  const [left, middle, right] = wash.base;
  return (
    <View
      pointerEvents="none"
      style={styles.wash}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="wash"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient
            id="frapp-wash-base"
            x1="0"
            y1="0.25"
            x2="1"
            y2="0.75"
          >
            <Stop offset="0" stopColor={left} />
            <Stop offset={String(wash.baseMiddle)} stopColor={middle} />
            <Stop offset="1" stopColor={right} />
          </LinearGradient>
          {wash.blobs.map((blob, index) => (
            <RadialGradient
              key={index}
              id={`frapp-wash-blob-${index}`}
              cx={BLOBS[index]!.cx}
              cy={BLOBS[index]!.cy}
              r={BLOBS[index]!.r}
              gradientUnits="userSpaceOnUse"
            >
              <Stop
                offset="0"
                stopColor={blob.color}
                stopOpacity={blob.opacity}
              />
              <Stop offset="1" stopColor={blob.color} stopOpacity={0} />
            </RadialGradient>
          ))}
          <LinearGradient id="frapp-wash-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop
              offset="0"
              stopColor={color.ground}
              stopOpacity={WASH_FADE_FLOOR}
            />
            <Stop offset="1" stopColor={color.ground} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#frapp-wash-base)" />
        {wash.blobs.map((_, index) => (
          <Rect
            key={index}
            width="100%"
            height="100%"
            fill={`url(#frapp-wash-blob-${index})`}
          />
        ))}
        <Rect width="100%" height="100%" fill="url(#frapp-wash-fade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wash: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: wash.heightPhone,
  },
});
