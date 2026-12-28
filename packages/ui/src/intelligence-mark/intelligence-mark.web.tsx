import { aroundAskName, ASK_NAME_PARTS } from "@repo/validation";
import { webLook } from "../look/web";
import type { IntelligenceMarkLook } from "./intelligence-mark.look";
import {
  type IntelligenceMarkProps,
  markPicks,
  type WithMarkProps,
} from "./intelligence-mark.model";

const uiClass = webLook<IntelligenceMarkLook>("intelligence-mark");

/**
 * Frapp Intelligence's name as its own mark. It is type, not a picture, so it
 * stands in a line of words on their baseline, never centered beside words of
 * another size.
 */
export function IntelligenceMark({ size }: IntelligenceMarkProps) {
  return (
    <span className={uiClass("name", markPicks(size), "fr:whitespace-nowrap")}>
      {`${ASK_NAME_PARTS.first} `}
      <span className={uiClass("second")}>{ASK_NAME_PARTS.second}</span>
    </span>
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
