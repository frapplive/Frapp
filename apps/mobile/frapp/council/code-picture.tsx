import { useMemo, type RefObject } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { drawQr } from "@repo/formatting/qr";
import { paper } from "@repo/theme/paper";
import { color, size } from "@repo/theme/phone";

/**
 * A code drawn out of sight, for its picture (`shareCodePicture`): the phone
 * makes one only from a drawing on screen.
 */
export function CodePicture({
  value,
  drawnRef,
}: {
  value: string;
  drawnRef: RefObject<Svg | null>;
}) {
  const { side, quiet, path } = useMemo(
    () => drawQr(value, { mark: false }),
    [value],
  );
  const across = side + quiet * 2;
  return (
    <View
      style={styles.unseen}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <Svg
        ref={drawnRef}
        viewBox={`${-quiet} ${-quiet} ${across} ${across}`}
        width={size.qrCode}
        height={size.qrCode}
      >
        <Rect
          x={-quiet}
          y={-quiet}
          width={across}
          height={across}
          fill={color.mainButton}
        />
        <Path d={path} fill={paper.ink} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  unseen: { position: "absolute", opacity: 0 },
});
