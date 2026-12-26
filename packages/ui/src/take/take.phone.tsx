import { Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { takeLook } from "./take.look";
import { takePicks, type TakeProps } from "./take.model";

const ui = phoneLook(takeLook);

/** A card's button. The press that lies over it is the caller's, and says it. */
export function Take(props: TakeProps) {
  const { tone, button } = takePicks(props);
  return (
    <View {...ui("frame", { tone, button })}>
      <Text {...ui("word", { tone })} numberOfLines={1} adjustsFontSizeToFit>
        {props.word}
      </Text>
    </View>
  );
}
