import { Fragment } from "react";
import { StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { SkeletonWords } from "../skeleton/skeleton.phone";
import { figuresLook } from "./figures.look";
import { cellPicks, type FiguresProps, USUAL } from "./figures.model";

const ui = phoneLook(figuresLook);

/** A few numbers side by side. What a press does is the caller's. */
export function Figures({ figures, around }: FiguresProps) {
  return (
    <View {...ui("frame")}>
      {figures.map((each, at) => (
        <Fragment key={each.key}>
          {around(
            each,
            <View {...ui("cell", cellPicks(at))}>
              <Text {...ui("figure")} numberOfLines={1} adjustsFontSizeToFit>
                {each.figure}
              </Text>
              <Text {...ui("label")} numberOfLines={2}>
                {each.label}
              </Text>
            </View>,
          )}
        </Fragment>
      ))}
    </View>
  );
}

/** The same numbers on their way. */
export function FigureBars() {
  return (
    <View
      {...ui("frame")}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {USUAL.map((at) => (
        <View key={at} style={styles.share}>
          <View {...ui("cell", cellPicks(at))}>
            <SkeletonWords size="heading" width="short" centered />
            <SkeletonWords size="label" width="medium" centered />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ share: { flex: 1 } });
