import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { fileTileLook } from "./file-tile.look";
import type { FileTileProps } from "./file-tile.model";

const ui = phoneLook(fileTileLook);

/** What kind of file it is. The row beside it says so in words. */
export function FileTile({ says, color }: FileTileProps) {
  return (
    <View
      {...ui("frame", { color })}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {typeof says === "string" ? (
        <Text {...ui("letters")} numberOfLines={1} adjustsFontSizeToFit>
          {says}
        </Text>
      ) : (
        says.mark
      )}
    </View>
  );
}
