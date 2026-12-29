import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { personLook } from "./person.look";
import type { PersonProps } from "./person.model";

const ui = phoneLook(personLook);

/** A person in a row of them. What a press does is the caller's, around it. */
export function Person({ face, name, line, note }: PersonProps) {
  return (
    <View {...ui("frame")}>
      {face}
      <View {...ui("words")}>
        <Text {...ui("name")} numberOfLines={1}>
          {name}
        </Text>
        {line ? (
          <Text {...ui("line")} numberOfLines={3}>
            {line}
          </Text>
        ) : null}
        {note ? (
          <Text {...ui("note")} numberOfLines={2}>
            {note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
