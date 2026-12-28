import type { AskSuggestion as Suggestion } from "@repo/validation";

export type AskSuggestionProps = {
  suggestion: Pick<Suggestion, "kind" | "text">;
};

/** Its recorded name: its words can name a record. */
export const ASK_SUGGESTION_TRACK = "Ask suggestion";
