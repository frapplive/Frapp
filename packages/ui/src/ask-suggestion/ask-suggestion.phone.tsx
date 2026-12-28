import { askSuggestionSymbol } from "@repo/hooks/ask-symbols";
import { space } from "@repo/theme/phone";
import { Pressable, Text, View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { askSuggestionLook } from "./ask-suggestion.look";
import {
  ASK_SUGGESTION_TRACK,
  type AskSuggestionProps,
} from "./ask-suggestion.model";

const ui = phoneLook(askSuggestionLook);
const at = (pressed: boolean) =>
  ui("frame", { press: pressed ? "fill" : undefined });
const symbol = ui("symbol");

/** One a line tall, for what holds room for a few that are on their way. */
export const ASK_SUGGESTION_HEIGHT = space[12];

/** One thing someone could ask Frapp right now. */
export function AskSuggestion({
  suggestion,
  onPress,
}: AskSuggestionProps & { onPress: () => void }) {
  return (
    <Pressable
      {...pressTag(ASK_SUGGESTION_TRACK)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={suggestion.text}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <View {...symbol}>
        <Symbol
          name={askSuggestionSymbol(suggestion)}
          tint={colorsOf(symbol).color}
        />
      </View>
      <Text {...ui("words")}>{suggestion.text}</Text>
    </Pressable>
  );
}
