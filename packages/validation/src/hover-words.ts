/**
 * The rule for a hover word (Paul, 2026-12-14): the small label a symbol or a
 * control shows on hover, on focus or on a phone tap names the thing in two
 * to four words. It never explains the rule behind it.
 *
 * - "Required: missing it counts as absent" is "Required event".
 * - "Late: arrived after check-in closed" is "Late".
 * - "Only Actives can open files in this folder" is "Actives only · 38".
 * - "Muted: you won't get pushes here" is "Muted".
 * - "Pending: waiting for an officer to approve" is "Waiting on approval".
 *
 * What a rule means belongs in Settings or help, where a person goes to
 * read it, not under the pointer. Both apps' `HoverWord` hold every word
 * they draw to this in tests (`packages/ui/src/hover-word`), so a word that
 * breaks it fails the spec of whatever screen draws it.
 *
 * A word that is the thing's own text and not Frapp's label (a full time, a
 * name, a quote, who reacted) is drawn `verbatim` and not held to it.
 */

/** The most words a hover word has. */
export const HOVER_WORD_MOST_WORDS = 4;

/** What makes a word a word: it holds a letter or a digit ("·" doesn't). */
const COUNTS = /[\p{L}\p{N}]/u;

/**
 * Why a hover word breaks the rule, or null when it keeps it. The reason is
 * written for the developer whose spec failed, not for a member.
 */
export function hoverWordProblem(word: string): string | null {
  const trimmed = word.trim();
  if (!trimmed) return null;
  const words = trimmed.split(/\s+/).filter((part) => COUNTS.test(part));
  if (words.length > HOVER_WORD_MOST_WORDS) {
    return `has ${words.length} words; a hover word names the thing in ${HOVER_WORD_MOST_WORDS} or fewer`;
  }
  if (/:\s/.test(trimmed)) {
    return "explains after a colon; name the thing and put the rule in Settings or help";
  }
  if (/[.!?]$/.test(trimmed)) {
    return "is a sentence; name the thing, without a full stop";
  }
  return null;
}

/**
 * The failure a spec reports for a word that breaks the rule, or null. Each
 * app's `HoverWord` throws it in tests only: in a build a person runs, a
 * long word is drawn as it is.
 */
export function hoverWordFailure(
  word: string | null | undefined,
): string | null {
  const problem = word ? hoverWordProblem(word) : null;
  return problem
    ? `Hover word "${word}" ${problem} (spec/ui/design-system/frapp-ui.md § HoverWord). If it is the thing's own text (a time, a name, a quote), draw it verbatim.`
    : null;
}
