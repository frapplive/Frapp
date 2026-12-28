import { useState } from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";
import { color, wash } from "@repo/theme/phone";
import { WASH_FADE_STOPS } from "./wash.model";

export { WASH_FADE_STOPS } from "./wash.model";

/**
 * The line a CSS `linear-gradient(<angle>deg, ...)` runs along, over a box
 * `width` by `height`: through the box's centre at `angle` (0 is up, 90 is
 * right), and long enough that the first and last stops land exactly on
 * the two corners it points away from and towards. In the box's own
 * points, for a gradient in `userSpaceOnUse`, so the wash reads the same
 * angle at every screen shape (#6685), as web's does.
 */
export function gradientLine(
  angle: number,
  width: number,
  height: number,
): { x1: number; y1: number; x2: number; y2: number } {
  const radians = (angle * Math.PI) / 180;
  const dx = Math.sin(radians);
  const dy = -Math.cos(radians);
  const half = (Math.abs(width * dx) + Math.abs(height * dy)) / 2;
  const cx = width / 2;
  const cy = height / 2;
  return {
    x1: cx - dx * half,
    y1: cy - dy * half,
    x2: cx + dx * half,
    y2: cy + dy * half,
  };
}

/**
 * Frapp's color wash: the field of color at the top of a screen, behind
 * the glass chrome, fading out downwards into the ground. Each blob is a
 * radial fade, which is what a blurred circle looks like, drawn without a
 * blur the phone would have to compute. Only this
 * component draws with the wash tokens. It takes no touches and reads as
 * nothing to a screen reader.
 */
export function Wash() {
  const [left, middle, right] = wash.base;
  const window = useWindowDimensions();
  const [width, setWidth] = useState(window.width);
  const line = gradientLine(wash.angle, width, wash.heightPhone);
  return (
    <View
      pointerEvents="none"
      style={styles.wash}
      onLayout={(event: LayoutChangeEvent) =>
        setWidth(event.nativeEvent.layout.width)
      }
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="wash"
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient
            id="frapp-wash-base"
            gradientUnits="userSpaceOnUse"
            x1={line.x1}
            y1={line.y1}
            x2={line.x2}
            y2={line.y2}
          >
            <Stop offset="0" stopColor={left} />
            <Stop offset={String(wash.baseMiddle)} stopColor={middle} />
            <Stop offset="1" stopColor={right} />
          </LinearGradient>
          {wash.blobsPhone.map((drawn, index) => {
            const blob = wash.blobs[drawn.blob];
            return (
              <RadialGradient
                key={index}
                id={`frapp-wash-blob-${index}`}
                cx={drawn.cx}
                cy={drawn.cy}
                r={drawn.r}
                gradientUnits="userSpaceOnUse"
              >
                <Stop
                  offset="0"
                  stopColor={blob.color}
                  stopOpacity={drawn.opacity}
                />
                <Stop offset="1" stopColor={blob.color} stopOpacity={0} />
              </RadialGradient>
            );
          })}
          <LinearGradient id="frapp-wash-fade" x1="0" y1="0" x2="0" y2="1">
            {WASH_FADE_STOPS.map((stop) => (
              <Stop
                key={stop.offset}
                offset={String(stop.offset)}
                stopColor={color.ground}
                stopOpacity={stop.opacity}
              />
            ))}
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#frapp-wash-base)" />
        {wash.blobsPhone.map((_, index) => (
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
