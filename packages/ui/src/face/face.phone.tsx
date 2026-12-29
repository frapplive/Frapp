import { space } from "@repo/theme/phone";
import { faceLabel } from "@repo/validation";
import { Image } from "expo-image";
import {
  type ImageStyle,
  type StyleProp,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  chapterPlate,
  type MarkedChapter,
} from "../chapter-mark/chapter-mark.model";
import { colorsOf, phoneLook } from "../look/phone";
import { BAR_WORD_MAX_SCALE } from "../stands-on/stands-on.phone";
import { Symbol } from "../symbol/symbol.phone";
import { faceLook } from "./face.look";
import { faceDrawn, type FaceProps as Said, type FaceSize } from "./face.model";
import { usePhoto } from "./use-photo";

export type { FaceSize };
/** A photo is an address, or a picture that came with the app (`require`). */
type FaceProps = Said<string | number>;

const ui = phoneLook(faceLook);

/** The picture of a person or of a thing. */
export function Face(props: FaceProps) {
  const { name, src, away = null, symbol, badge, gold, on, chapter } = props;
  const { photo, without, onLoad, onError } = usePhoto(src);
  const { picks, fill, ink, symbolSize, letters } = faceDrawn(props);
  const painted = fill ? { backgroundColor: fill } : null;
  const frame = ui("frame", picks);
  const face = (
    <View
      {...frame}
      collapsable={false}
      accessible={Boolean(name)}
      accessibilityRole="image"
      accessibilityLabel={faceLabel(name, away)}
      style={[frame.style, styles.face, away ? null : painted]}
    >
      {away ? (
        <View {...ui("fill")} style={[ui("fill").style, painted]} />
      ) : null}
      {without && symbol ? (
        <Symbol
          name={symbol}
          size={symbolSize}
          tint={ink ?? colorsOf(frame).color}
        />
      ) : null}
      {without && letters ? (
        <Text
          {...ui("letters", picks)}
          style={[ui("letters", picks).style, ink ? { color: ink } : null]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {letters}
        </Text>
      ) : null}
      {photo ? (
        <Image
          {...ui("photo", picks)}
          style={ui("photo", picks).style as StyleProp<ImageStyle>}
          source={typeof photo === "string" ? { uri: photo } : photo}
          contentFit="cover"
          onLoad={onLoad}
          onError={onError}
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : null}
      {gold ? <View {...ui("gold")} pointerEvents="none" /> : null}
    </View>
  );
  if (!badge && !chapter) return face;
  return (
    <View style={styles.face}>
      {face}
      {chapter ? (
        <ChapterLetters chapter={chapter} on={on} />
      ) : (
        <View
          {...ui("badge", { on })}
          style={[ui("badge", { on }).style, styles.badge]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {typeof badge === "string" ? (
            <Text {...ui("mark")}>{badge}</Text>
          ) : (
            badge
          )}
        </View>
      )}
    </View>
  );
}

function ChapterLetters({
  chapter,
  on,
}: Pick<FaceProps, "on"> & { chapter: MarkedChapter }) {
  const { letters, stub, ink } = chapterPlate(chapter);
  const plate = ui("chapter", { on });
  return (
    <View
      {...plate}
      style={[plate.style, styles.chapter, { backgroundColor: stub }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        {...ui("said", { ink })}
        numberOfLines={1}
        // The face doesn't grow with the text, so the letters would cover it.
        maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
      >
        {letters}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  face: { flexShrink: 0 },
  badge: { right: -space[1], bottom: -space[1] },
  chapter: { right: -space[2], bottom: -space[1.5] },
});
