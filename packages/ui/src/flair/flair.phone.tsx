import { SANTA_HAT, type FlairGlyph } from "@repo/chat-core/holiday-flair";
import { size, space } from "@repo/theme/phone";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { phoneLook } from "../look/phone";
import { flairLook } from "./flair.look";
import { boxOf, HAT_TILT, markOf, type NameFlairProps } from "./flair.model";

const ui = phoneLook(flairLook);

/**
 * The Holiday season's flair: it sits beside the words, never behind them, and
 * a screen reader skips it, since it says nothing anyone needs.
 */
function Drawn({
  glyph,
  testID,
  style,
}: {
  glyph: FlairGlyph;
  testID: string;
  style: StyleProp<ViewStyle>;
}) {
  const { viewBox, aspect } = boxOf(glyph);
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={testID}
      style={[style, { aspectRatio: aspect }]}
    >
      <Svg width="100%" height="100%" viewBox={viewBox}>
        {glyph.paths.map((path) => (
          <Path key={path.d} {...path} />
        ))}
        {glyph.circles.map((circle) => (
          <Circle key={`${circle.cx}-${circle.cy}`} {...circle} />
        ))}
      </Svg>
    </View>
  );
}

/**
 * The hat, tipped onto the top right of the face it is laid over, whose box
 * must not clip it.
 */
export function FaceHat() {
  const { testID, style } = ui("hat");
  return (
    <Drawn glyph={SANTA_HAT} testID={testID} style={[style, styles.hat]} />
  );
}

/**
 * What follows a sender's name: holly, or that night's menorah. `inline` when
 * it stands in a line of words, where a view needs both its sides set.
 */
export function NameFlair({
  inline = false,
  ...props
}: NameFlairProps & { inline?: boolean }) {
  const glyph = markOf(props);
  const { testID, style } = ui("mark");
  const width = size.iconSmall * boxOf(glyph).aspect;
  return (
    <Drawn
      glyph={glyph}
      testID={testID}
      style={[style, inline ? { width } : null]}
    />
  );
}

const styles = StyleSheet.create({
  hat: {
    top: -space[2],
    right: -space[1.5],
    transform: [{ rotate: `${HAT_TILT}deg` }],
  },
});
