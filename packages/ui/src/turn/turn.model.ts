import type { ReactNode } from "react";

/** How many lines of a long question show until someone asks for the rest. */
export const FOLDED_LINES = 6;

export type QuestionProps = {
  children: ReactNode;
  /** Only its first lines. */
  folded?: boolean;
  /** Under the bubble: Show more, on a long one. */
  more?: ReactNode;
};

export type ReadStepProps = {
  /** The app's own sign for the kind of thing it read. */
  icon: ReactNode;
  /** "Read 3 tasks". */
  words: string;
  /** It couldn't be read. */
  failed?: boolean;
  /** Nothing after it, so no line down from it. */
  last?: boolean;
};

export type SourceProps = {
  icon: ReactNode;
  name: string;
  /** What part of it: "New business". */
  kind?: string | null;
  /** When it is from: "December 19". */
  day?: string | null;
};
