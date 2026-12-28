import type { AskSuggestionProps } from "./ask-suggestion.model";

export const askSuggestionStates: Record<string, AskSuggestionProps> = {
  "about an event": {
    suggestion: { kind: "event", text: "Who is coming to formal?" },
  },
  "about someone's dues": {
    suggestion: { kind: "dues", text: "When is my next payment due?" },
  },
  "a kind this build doesn't know": {
    suggestion: { kind: "songs", text: "Which songs do we sing?" },
  },
};
