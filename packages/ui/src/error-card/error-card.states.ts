import type { errorCardLook } from "./error-card.look";
import type { ErrorCardProps } from "./error-card.model";

type Part = keyof typeof errorCardLook.parts;

/** What a failure can be, the parts either drawing shows, and what it says. */
export const errorCardStates: Record<
  string,
  { props: ErrorCardProps; draws: Part[]; says: string[] }
> = {
  "a part that didn't load": {
    props: { title: "The directory didn't load", onRetry: () => {} },
    draws: ["frame", "words", "title"],
    says: ["The directory didn't load", "Try again"],
  },
  "with why": {
    props: {
      title: "The directory didn't load",
      error: new TypeError("Failed to fetch"),
      onRetry: () => {},
    },
    draws: ["frame", "words", "title", "line"],
    says: ["The directory didn't load", "No connection.", "Try again"],
  },
  "a refusal, which trying again won't change": {
    props: {
      title: "The report didn't open",
      error: { statusCode: 403, message: "Forbidden" },
      onRetry: () => {},
    },
    draws: ["frame", "words", "title", "line"],
    says: ["The report didn't open", "Your role can't do this."],
  },
  "in the page's own words": {
    props: { title: "Couldn't open the form", body: "It has closed." },
    draws: ["frame", "words", "title", "line"],
    says: ["Couldn't open the form", "It has closed."],
  },
};
