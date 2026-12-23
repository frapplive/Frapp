import { DEFAULT_POINT_WORDS, pointWord, type PointWords } from "./point-words";

/**
 * The words of the event form's rows (#5561), one copy for web's
 * `EventEditorDialog` and the phone's `NewEventSheet`, so the two read as
 * one form. The rows' marks are `@repo/theme/event-form-glyphs`.
 */

/**
 * `"10 points · Required"`: what picking a type sets, in its menu row, and
 * `"No points · Study hours"` for one that gives study hours (#8758).
 */
export function describeEventTypeSets(
  type: {
    point_value: number;
    is_mandatory: boolean;
    counts_study_hours?: boolean;
  },
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  const points =
    type.point_value === 0
      ? `No ${words.points}`
      : `${type.point_value} ${pointWord(type.point_value, words)}`;
  return [
    points,
    type.is_mandatory ? "Required" : null,
    type.counts_study_hours ? "Study hours" : null,
  ]
    .filter((part) => part !== null)
    .join(" · ");
}
