import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import {
  HOLLY_SPRIG,
  SANTA_HAT,
  menorahGlyph,
  type FlairGlyph,
} from "@repo/chat-core/holiday-flair";
import { size, space } from "@repo/theme/phone";

/**
 * The Holiday season's flair in the new chat (#6149, #6521; carried into
 * the pilot by Paul's 2026-12-03 ruling on #6450): a Santa hat on each
 * sender's face, and after their name a holly sprig, or during Hanukkah a
 * menorah lit to that night. The shapes and their paints are the season's
 * own (`@repo/chat-core/holiday-flair`), the ones today's chat and web
 * draw; this file only sizes them from the new tree's tokens.
 *
 * It sits beside the words, never behind them, and a screen reader skips
 * it: it says nothing a member needs.
 */
export type Flair = {
  /** The season is on for this chapter today (`useHolidayFlair`). */
  on: boolean;
  /** Lit candles during Hanukkah, else null: holly (`useHanukkahCandles`). */
  candles: number | null;
};

function Glyph({
  glyph,
  style,
  sized,
  testID,
}: {
  glyph: FlairGlyph;
  style: StyleProp<ViewStyle>;
  /** Both sides set from the glyph's shape, for a place that can't derive one. */
  sized?: (aspect: number) => ViewStyle;
  testID: string;
}) {
  const { width, height } = glyph.viewBox;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[style, { aspectRatio: width / height }, sized?.(width / height)]}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`}>
        {glyph.paths.map((path) => (
          <Path key={path.d} d={path.d} fill={path.fill} />
        ))}
        {glyph.circles.map((circle) => (
          <Circle
            key={`${circle.cx}-${circle.cy}`}
            cx={circle.cx}
            cy={circle.cy}
            r={circle.r}
            fill={circle.fill}
          />
        ))}
      </Svg>
    </View>
  );
}

/**
 * The hat, tipped onto the top right of the face it sits over: its parent
 * is the face's own box, which must not clip it.
 */
export function FaceHat() {
  return <Glyph glyph={SANTA_HAT} testID="flair-hat" style={styles.hat} />;
}

/**
 * What follows a sender's name: holly, or that night's menorah. `inline`
 * when it sits inside the words' `Text` (Compact's lead), where a view needs
 * both its sides set.
 */
export function NameFlair({
  candles,
  inline = false,
}: {
  candles: number | null;
  inline?: boolean;
}) {
  const style = inline ? null : styles.mark;
  const sized = inline ? inlineMark : undefined;
  return candles === null ? (
    <Glyph
      glyph={HOLLY_SPRIG}
      testID="flair-holly"
      style={style}
      sized={sized}
    />
  ) : (
    <Glyph
      glyph={menorahGlyph(candles)}
      testID={`flair-menorah-${candles}`}
      style={style}
      sized={sized}
    />
  );
}

function inlineMark(aspect: number): ViewStyle {
  return { height: size.iconSmall, width: size.iconSmall * aspect };
}

const styles = StyleSheet.create({
  hat: {
    position: "absolute",
    width: size.icon,
    top: -space[2],
    right: -space[1.5],
    transform: [{ rotate: "18deg" }],
  },
  // As tall as the name's own letters, so the line keeps its height.
  mark: { height: size.iconSmall, alignSelf: "center" },
});
