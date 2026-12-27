import { hoverWordFailure } from "@repo/validation";

/**
 * The word a control or a status shows: on hover and on keyboard focus on web,
 * on a tap on the phone. An icon button's name, a status symbol's word, the
 * reason a main action is greyed.
 *
 * It names what is there in two to four words ("Required event", "Late",
 * "Waiting on approval") and never explains the rule behind it
 * (`hoverWordProblem` in `@repo/validation/hover-words`). It never carries an
 * instruction or the only copy of something a person needs: a screen reader
 * reads the word as the control's name, or as a greyed main action's reason.
 */
export type HoverWordSaid = {
  /** What the control is or what the status says. */
  word: string;
  /** A second line: who and when ("Jordan Hale · Dec 3"). */
  detail?: string;
  /**
   * The word is the thing's own text, not a label Frapp words: a full time, a
   * name, a quote, who reacted. It isn't held to the two-to-four-word rule.
   */
  verbatim?: boolean;
};

/** What a screen reader hears for both lines. */
export const hoverWordRead = ({ word, detail }: HoverWordSaid) =>
  detail ? `${word}. ${detail}` : word;

/**
 * In tests, a word that breaks the hover word rule fails the spec of the
 * screen that draws it. A build a person runs draws it as it is.
 */
export function holdHoverWord(word: string | null | undefined) {
  // Vitest sets VITEST in every run; NODE_ENV may already say development.
  // eslint-disable-next-line turbo/no-undeclared-env-vars -- the test runner sets it, never a build
  if (typeof process === "undefined" || !process.env.VITEST) return;
  const failure = hoverWordFailure(word);
  if (failure) throw new Error(failure);
}
