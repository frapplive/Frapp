import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { noteLook } from "./note.look";
import type { NoteProps } from "./note.model";

const ui = phoneLook(noteLook);

/** What somebody wrote about a person. */
export function Note({ face, name, day, words, writing, on, menu }: NoteProps) {
  return (
    <View {...ui("frame")}>
      {face}
      <View {...ui("main")}>
        <View {...ui("head")}>
          <Text {...ui("name")}>{name}</Text>
          <Text {...ui("day", { on })}>{day}</Text>
        </View>
        {writing ? words : <Text {...ui("words")}>{words}</Text>}
      </View>
      {menu ? <View {...ui("menu")}>{menu}</View> : null}
    </View>
  );
}
