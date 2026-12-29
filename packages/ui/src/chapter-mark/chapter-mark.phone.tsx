import { markLetterPlace } from "@repo/hooks/chapter-identity";
import { font } from "@repo/theme/phone";
import { Image, type ImageStyle } from "expo-image";
import { type StyleProp, Text, View } from "react-native";
import Svg, { Text as SvgText } from "react-native-svg";
import { chapterLook } from "../look/phone";
import { chapterMarkLook } from "./chapter-mark.look";
import {
  ACROSS,
  chapterMarkDrawn,
  MARK_BOX,
  type ChapterMarkProps,
} from "./chapter-mark.model";

export { markOf } from "./chapter-mark.model";

const useLook = chapterLook(chapterMarkLook);

/** The chapter's mark. The name beside it is what a screen reader says. */
export function ChapterMark(props: ChapterMarkProps) {
  const ui = useLook();
  const { picture, letters, ink, cut, picks } = chapterMarkDrawn(props);
  const place = markLetterPlace(letters, ACROSS);
  const drawn = ui("picture");
  const written = ui("letters", picks);
  const frame = ui("frame", picks);
  return (
    <View
      {...frame}
      style={[frame.style, cut ? { backgroundColor: cut } : null]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {picture ? (
        <Image
          testID={drawn.testID}
          style={drawn.style as StyleProp<ImageStyle>}
          source={{ uri: picture }}
        />
      ) : picks.size === "fill" ? (
        <Svg {...drawn} viewBox={MARK_BOX}>
          <SvgText
            {...ui("shape", picks)}
            {...(ink && { fill: ink })}
            x={place.x}
            y={place.y}
            fontSize={place.size}
            fontFamily={font.bold}
            textAnchor="middle"
          >
            {letters}
          </SvgText>
        </Svg>
      ) : (
        <Text
          {...written}
          style={[written.style, ink ? { color: ink } : null]}
          numberOfLines={1}
        >
          {letters}
        </Text>
      )}
    </View>
  );
}
