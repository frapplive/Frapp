import type { ReactNode } from "react";

export type SectionHeaderProps = {
  /** In sentence case. */
  title: string;
  /**
   * `title` names a part of a page. `label`, small and grey, names a shelf of
   * rows, or a part inside one.
   */
  size?: "title" | "label";
  /** "4 people · 1 done", or a number, quieter than the title and after it. */
  count?: string | number;
  /**
   * `warn` for a count that asks for something: "Suggested tasks 5". `unread`
   * for one of what is new, drawn as the bar draws it.
   */
  countTone?: "warn" | "unread";
  /** Its add button, right after the title and count. */
  add?: ReactNode;
  /** One quiet action at the far edge: a `LinkButton` ("Add people"). */
  action?: ReactNode;
  /** With `onFoldedChange`: whether the section is folded away. */
  folded?: boolean;
  /** A press on the title folds the section, and an arrow after it says so. */
  onFoldedChange?: (folded: boolean) => void;
  /** The fold's recorded name (#8313): a title can be a member's words. */
  track?: string;
};

export const FOLD_TRACK = "Section heading";
