import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { space } from "@repo/theme/phone";
import { PhotoFade } from "./photo-fade";

/** How dark the poster is under the clock, so the time stays readable. */
const CLOCK_SHADE = 0.45;

/** How tall the poster is against the screen's width. */
const POSTER_RATIO = 1.1;

/** The room a poster fills. */
export function usePosterSize(): { width: number; height: number } {
  const { width } = useWindowDimensions();
  return { width, height: Math.round(width * POSTER_RATIO) };
}

/**
 * A photo as the top of a screen (Paul, 2026-12-14, for your Profile; an
 * album's cover too): it fills the screen's width from its very top, under
 * the status bar, and fades into the ground where the name sits on it. The
 * screen asks for `bleed`. `children` is the photo, and `over` what stands
 * on it.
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
  // A little dark under the status bar so the clock reads on a bright photo,
  // clear through the middle, then into the ground at the foot.
  const head = Math.min(0.3, (top + space[14]) / height);
  return (
    <View style={{ height }}>
      {children}
      <PhotoFade
        stops={[
          { at: 0, dark: CLOCK_SHADE },
          { at: head, dark: 0 },
          { at: 0.55, dark: 0 },
          { at: 1, dark: 1 },
        ]}
      />
      {over}
    </View>
  );
}
