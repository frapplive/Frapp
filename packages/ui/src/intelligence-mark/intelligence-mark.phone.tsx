import { aroundAskName, ASK_COPY, ASK_NAME_PARTS } from "@repo/validation";
import { Text } from "react-native";
import { phoneLook } from "../look/phone";
import { intelligenceMarkLook } from "./intelligence-mark.look";
import {
  type IntelligenceMarkProps,
  markPicks,
  type WithMarkProps,
} from "./intelligence-mark.model";

const ui = phoneLook(intelligenceMarkLook);

/**
 * Frapp Intelligence's name as its own mark. It is type, not a picture, so it
 * stands inside the `Text` it reads with, or in a row aligned by baseline.
 */
export function IntelligenceMark({ size }: IntelligenceMarkProps) {
  return (
    <Text
      {...ui("name", markPicks(size))}
      accessibilityLabel={ASK_COPY.name}
      numberOfLines={1}
    >
      {`${ASK_NAME_PARTS.first} `}
      <Text {...ui("second")}>{ASK_NAME_PARTS.second}</Text>
    </Text>
  );
}

/** Words that say the name, with the mark in its place. */
export function WithMark({ words, size }: WithMarkProps) {
  const around = aroundAskName(words);
  if (!around) return words;
  return (
    <>
      {around.before}
      <IntelligenceMark size={size} />
      {around.after}
    </>
  );
}
