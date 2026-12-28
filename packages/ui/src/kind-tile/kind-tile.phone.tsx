import { Pressable, Text, View } from "react-native";
import { Picture } from "../drawing/drawing.phone";
import { selectionHaptic } from "../haptics/haptics.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { kindTileLook } from "./kind-tile.look";
import {
  KIND_TILE_TRACK,
  kindTilePicks,
  type KindTileProps,
} from "./kind-tile.model";

const ui = phoneLook(kindTileLook);

/** A kind of thing on the calendar, which a press shows or hides. */
export function KindTile(props: KindTileProps) {
  const { name, picture, on, onPress } = props;
  const { state, dot } = kindTilePicks(props);
  const at = (pressed: boolean) =>
    ui("frame", { by: "touch", press: pressed ? "fade" : undefined });
  return (
    <Pressable
      {...pressTag(KIND_TILE_TRACK)}
      testID={at(false).testID}
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityState={{ checked: on }}
      onPress={() => {
        selectionHaptic();
        onPress();
      }}
      style={({ pressed }) => at(pressed).style}
    >
      <Picture name={picture} {...ui("picture", { state })} />
      <Text {...ui("name", { state })} numberOfLines={2}>
        {name}
      </Text>
      <View {...ui("dot", dot)} />
    </Pressable>
  );
}
