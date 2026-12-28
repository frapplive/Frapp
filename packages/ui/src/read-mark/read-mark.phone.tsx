import { Text, View } from "react-native";
import { chapterLook, colorsOf } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { readMarkLook } from "./read-mark.look";
import { readMarkDrawn, type ReadMarkProps } from "./read-mark.model";

const useLook = chapterLook(readMarkLook);

/** On a conversation's row: the mark alone, its word said. */
export function ReadMark({ status }: ReadMarkProps) {
  const { symbol, words } = readMarkDrawn(status);
  const mark = useLook()("mark", { status });
  return (
    <View
      {...mark}
      accessible
      accessibilityRole="image"
      accessibilityLabel={words}
    >
      <Symbol name={symbol} size="small" tint={colorsOf(mark).color} />
    </View>
  );
}

/** Under the message itself, with its word. */
export function ReadLine({ status }: ReadMarkProps) {
  const ui = useLook();
  return (
    <View {...ui("line")}>
      <ReadMark status={status} />
      <Text {...ui("words")}>{readMarkDrawn(status).words}</Text>
    </View>
  );
}
