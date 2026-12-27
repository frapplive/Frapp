import { View } from "react-native";
import { shapeSets } from "@repo/theme/tokens";
import { phoneLook } from "../look/phone";
import { densityPictureLook } from "./density-picture.look";
import {
  PICTURE_PANES,
  type DensityPictureProps,
} from "./density-picture.model";

const ui = phoneLook(densityPictureLook);

/** A density, drawn at its own sizes. Its name under it says it in words. */
export function DensityPicture({ density }: DensityPictureProps) {
  const { size } = shapeSets[density];
  const page = ui("page");
  return (
    <View
      {...page}
      style={[page.style, { padding: size.screenInset, gap: size.paneGap }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {PICTURE_PANES.map((rows) => (
        <View key={rows[0]} {...ui("pane")}>
          {rows.map((row) => (
            <View key={row} {...ui("row")}>
              <View {...ui("face")} />
              <View {...ui("lines")}>
                <View {...ui("line", { of: "name" })} />
                <View {...ui("line", { of: "words" })} />
              </View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
