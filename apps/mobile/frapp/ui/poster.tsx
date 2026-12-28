import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { coverShade, space } from "@repo/theme/phone";
import { BACK_LINE } from "@repo/ui/phone/way-back";
import { PhotoFade } from "@repo/ui/phone/photo-fade";

/** How dark the poster is under the clock and Back, so both stay readable. */
const TOP_SHADE = 0.45;

/** How tall the poster is against the screen's width. */
const POSTER_RATIO = 1.1;

/** The room a poster fills. */
export function usePosterSize(): { width: number; height: number } {
  const { width } = useWindowDimensions();
  return { width, height: Math.round(width * POSTER_RATIO) };
}

/**
 * A photo as the top of a screen, an album's cover (Paul, 2026-12-25,
 * "Poster"): it fills the screen's width from its very top, under the status
 * bar, and fades into the ground where the words sit on it. The screen asks
 * for `bleed`. `children` is the photo and `over` what stands on it.
 */
export function Poster({
  children,
  over,
}: {
  children: ReactNode;
  over?: ReactNode;
}) {
  const { height } = usePosterSize();
  const { top } = useSafeAreaInsets();
  // Dark to the end of Back's line, so it and the clock read on a bright
  // photo, clear through the middle, then into the ground at the foot.
  const line = (top + BACK_LINE) / height;
  const clear = Math.min(0.38, line + space[14] / height);
  return (
    <View style={{ height }}>
      {children}
      <PhotoFade
        stops={[
          { at: 0, dark: TOP_SHADE },
          { at: line, dark: TOP_SHADE },
          { at: clear, dark: 0 },
          ...coverShade.poster,
        ]}
      />
      {over}
    </View>
  );
}
