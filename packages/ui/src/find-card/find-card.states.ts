import type { FindWordsProps } from "./find-card.model";

/** A row's words, and whether it opens something or is there to set up. */
export const findCardStates: Record<
  string,
  { words: FindWordsProps; pill?: string }
> = {
  "on Frapp already": {
    words: {
      title: "Omega Tau",
      detail: "Westlake University",
      status: "On Frapp",
    },
  },
  "one to set up": {
    words: {
      title: "Omega Tau",
      detail: "Hartwell College",
      status: "Not on Frapp yet",
    },
    pill: "Set up",
  },
  "by its name alone": { words: { title: "Westlake University" } },
};
