import { JOIN_WORDS } from "@repo/validation";
import { Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { phoneLook } from "../look/phone";
import { movedInLook } from "./moved-in.look";
import type { MovedInProps } from "./moved-in.model";

const ui = phoneLook(movedInLook);

/** "Jordan Reyes moved in": their face in a lit room, and the line. */
export function MovedInTile({ name, src }: MovedInProps) {
  return (
    <View {...ui("tile")}>
      <View {...ui("room")}>
        <Face name={name} src={src} size="small" />
      </View>
      <Text {...ui("words")}>
        {emojiText(JOIN_WORDS.movedIn(name), "label")}
      </Text>
    </View>
  );
}
