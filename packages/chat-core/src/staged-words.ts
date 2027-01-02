import { stagedFor } from "./staged";

/**
 * Words on their way to the conversation they were sent to: Send in chat on
 * a link in a Frapp Intelligence answer (#8555). Receive them once the saved
 * draft is in the box, since they go after it.
 */
export const { stage: stageWords, receive: receiveStagedWords } =
  stagedFor<string>();

/** A draft with `words` after it, a space between. */
export function draftWithWords(draft: string, words: string): string {
  return !draft || /\s$/.test(draft) ? draft + words : `${draft} ${words}`;
}
