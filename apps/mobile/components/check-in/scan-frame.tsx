import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import type { SignetTokens } from "@repo/theme/signet";
import { useFrappTheme } from "@/lib/theme";

/** The frame's largest side: a code across the room still fills it. */
const FRAME_MAX = 280;
/** Each corner bracket's arm, and its stroke. */
const BRACKET_ARM = 32;
const BRACKET_STROKE = 3;
/** The code drawn in an empty frame. */
const CODE_GLYPH_SIZE = 72;

/**
 * s18's scan frame (#5572): a square with corner brackets around where the
 * code goes, the way Apple Wallet's and Eventbrite's scanners draw it. The
 * picture is the instruction, so the screen carries no paragraph saying where
 * to point the camera.
 *
 * Empty, it draws a code in the middle; with children (the camera, or the
 * camera's permission fallback from `check-in-scanner.tsx`), they fill it and
 * the brackets sit on top. One frame for both, so opening Scan code fills the
 * square the member was already looking at instead of swapping in another.
 */
export function ScanFrame({ children }: { children?: ReactNode }) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const corners = [
    styles.topLeft,
    styles.topRight,
    styles.bottomLeft,
    styles.bottomRight,
  ];

  return (
    <View style={styles.frame}>
      {children ?? (
        <View
          style={styles.empty}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <CodeGlyph color={tokens.color.text.muted} />
        </View>
      )}
      {corners.map((corner, index) => (
        <View
          key={index}
          pointerEvents="none"
          style={[styles.corner, corner]}
        />
      ))}
    </View>
  );
}

/** A QR code in the app's line-glyph style (iconography.md §1). */
function CodeGlyph({ color }: { color: string }) {
  const finder = (x: number, y: number) => (
    <>
      <Rect
        x={x}
        y={y}
        width={6}
        height={6}
        rx={1}
        fill="none"
        stroke={color}
        strokeWidth={1.2}
      />
      <Rect x={x + 2} y={y + 2} width={2} height={2} fill={color} />
    </>
  );
  return (
    <Svg width={CODE_GLYPH_SIZE} height={CODE_GLYPH_SIZE} viewBox="0 0 24 24">
      {finder(3, 3)}
      {finder(15, 3)}
      {finder(3, 15)}
      <Path
        d="M15 15h2v2h-2zM19 15h2v2h-2zM17 17h2v2h-2zM15 19h2v2h-2zM19 19h2v2h-2zM11 3h2v2h-2zM11 7h2v2h-2zM3 11h2v2H3zM7 11h2v2H7zM11 11h2v2h-2z"
        fill={color}
      />
    </Svg>
  );
}

function createStyles(tokens: SignetTokens) {
  const radius = tokens.radius.cardLarge;
  const ink = tokens.color.text.foreground;
  return StyleSheet.create({
    frame: {
      width: "100%",
      maxWidth: FRAME_MAX,
      aspectRatio: 1,
      borderRadius: radius,
      borderWidth: 1,
      borderColor: tokens.color.border.hairline,
      backgroundColor: tokens.color.surface.surface1,
      overflow: "hidden",
    },
    empty: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    corner: {
      position: "absolute",
      width: BRACKET_ARM,
      height: BRACKET_ARM,
      borderColor: ink,
    },
    topLeft: {
      top: 0,
      left: 0,
      borderTopWidth: BRACKET_STROKE,
      borderLeftWidth: BRACKET_STROKE,
      borderTopLeftRadius: radius,
    },
    topRight: {
      top: 0,
      right: 0,
      borderTopWidth: BRACKET_STROKE,
      borderRightWidth: BRACKET_STROKE,
      borderTopRightRadius: radius,
    },
    bottomLeft: {
      bottom: 0,
      left: 0,
      borderBottomWidth: BRACKET_STROKE,
      borderLeftWidth: BRACKET_STROKE,
      borderBottomLeftRadius: radius,
    },
    bottomRight: {
      bottom: 0,
      right: 0,
      borderBottomWidth: BRACKET_STROKE,
      borderRightWidth: BRACKET_STROKE,
      borderBottomRightRadius: radius,
    },
  });
}
