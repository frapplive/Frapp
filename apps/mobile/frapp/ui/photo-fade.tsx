import { useId } from "react";
import { StyleSheet } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { color } from "@repo/theme/phone";

/** How dark the ground is over a photo, at a place from its top (0) to its foot (1). */
export type FadeStop = { at: number; dark: number };

/**
 * The ground laid over a photo so the words on it read, whatever it is of.
 * It fills what it is in, and takes no touches.
 */
export function PhotoFade({ stops }: { stops: readonly FadeStop[] }) {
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
              stopColor={color.ground}
              stopOpacity={dark}
            />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}
