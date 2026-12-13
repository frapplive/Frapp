import {
  DEFAULT_POINT_WORDS,
  POINTS_ADJUSTMENT_MAX,
  raised,
  type PointWords,
} from "@repo/validation";

/**
 * A points field as typed, for the new app's New event and New task forms
 * (#7008): blank is none, otherwise a whole number up to the ledger's
 * ceiling (`POINTS_ADJUSTMENT_MAX`, which the API holds both to). `null`
 * when it isn't one, and the form says {@link POINTS_INPUT_PROBLEM}.
 */
export function pointsFromInput(input: string): number | null {
  const text = input.trim();
  if (!text) return 0;
  if (!/^\d+$/.test(text)) return null;
  const points = Number(text);
  return points <= POINTS_ADJUSTMENT_MAX ? points : null;
}

/**
 * What a points field says when {@link pointsFromInput} refuses it, in the
 * chapter's word (#7551): "Merits must be a whole number, up to 100,000".
 */
export function pointsInputProblem(words: PointWords): string {
  return `${raised(words.points)} must be a whole number, up to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}`;
}

/**
 * {@link pointsInputProblem} in the default words: what a form's check
 * returns, which a screen that knows the chapter's word says in it instead.
 */
export const POINTS_INPUT_PROBLEM = pointsInputProblem(DEFAULT_POINT_WORDS);

/**
 * A form check's problem as the screen says it: the points field's in the
 * chapter's word, any other as the check wrote it. The checks return the
 * default words, since they can't read the chapter; each form screen (event
 * and task, web and phone) says its problem through this one rule.
 */
export function formProblemText(
  problem: { field: string; text: string },
  words: PointWords,
): string {
  return problem.field === "points" ? pointsInputProblem(words) : problem.text;
}
