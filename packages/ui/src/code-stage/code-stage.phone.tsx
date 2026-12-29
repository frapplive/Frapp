import { Text, useWindowDimensions, View } from "react-native";
import { useNarrowPhone } from "@repo/theme/phone";
import { phoneLook } from "../look/phone";
import { ScanCode } from "../scan-code/scan-code.phone";
import { codeStageLook } from "./code-stage.look";
import type { CodeStageProps } from "./code-stage.model";

export type { CodeStageProps };

const ui = phoneLook(codeStageLook);

/** On its side, or on a tablet: how much of the height the code may take. */
const TALLEST = 0.68;
/** Its words are a sign's, large already: past this they'd push the code off. */
const WORDS_MAX_SCALE = 1.3;

/** A code with the whole phone to itself. */
export function CodeStage({
  name,
  line,
  code,
  foot,
  close,
  children,
}: CodeStageProps) {
  const { width, height } = useWindowDimensions();
  const size = useNarrowPhone() ? "small" : undefined;
  const spot = ui("code");
  return (
    <View {...ui("frame", { size })}>
      <View {...ui("words")}>
        <Text {...ui("name", { size })} maxFontSizeMultiplier={WORDS_MAX_SCALE}>
          {name}
        </Text>
        <Text
          {...ui("line", { size })}
          maxFontSizeMultiplier={WORDS_MAX_SCALE}
          accessibilityRole="header"
        >
          {line}
        </Text>
      </View>
      {code ? (
        <View
          testID={spot.testID}
          style={[spot.style, { width: Math.min(width, height * TALLEST) }]}
        >
          <ScanCode {...code} />
        </View>
      ) : null}
      {foot ? (
        <Text
          {...ui("link", { size })}
          maxFontSizeMultiplier={WORDS_MAX_SCALE}
          selectable
        >
          {foot}
        </Text>
      ) : null}
      {children}
      {close}
    </View>
  );
}
