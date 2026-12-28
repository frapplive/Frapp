import { color } from "@repo/theme/phone";
import { useId } from "react";
import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import type { PhotoFadeProps } from "./photo-fade.model";

/**
 * The dark laid over a photo so the words on it read, whatever it is of. It
 * fills what it is in, and takes no touches.
 */
export function PhotoFade({ stops, into = "ground" }: PhotoFadeProps) {
  // A gradient is found by its name, and a screen of covers has one each.
  const id = `photo-fade-${useId().replace(/\W/g, "")}`;
  return (
    <Svg
      width="100%"
      height="100%"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          {stops.map(({ at, dark }) => (
            <Stop
              key={at}
              offset={String(at)}
              stopColor={color[into]}
              stopOpacity={dark}
            />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
