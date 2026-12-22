import { DEFAULT_POINT_WORDS, pointWord, type PointWords } from "./point-words";

/**
 * The words of the event form's rows (#5561), one copy for web's
 * `EventEditorDialog` and the phone's `NewEventSheet`, so the two read as
 * one form. The rows' marks are `@repo/theme/event-form-glyphs`. `spec/ui/design-system/components.md`
 * § Property rows owns the pattern.
 */

/** `"10 points · Required"`: what picking a type sets, in its menu row. */
export function describeEventTypeSets(
  type: {
    point_value: number;
    is_mandatory: boolean;
  },
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  const points =
    type.point_value === 0
      ? `No ${words.points}`
      : `${type.point_value} ${pointWord(type.point_value, words)}`;
  return type.is_mandatory ? `${points} · Required` : points;
}
