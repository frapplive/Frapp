import { cn } from "./cn";
import { FOCUS_ON_PAPER_CLASS, REACH_CLASS } from "./focus";

/** A thing cut from paper that is pressed: the paper is the button. */
export const PAPER_CLASS =
  "fr:flex fr:flex-col fr:w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:text-inherit fr:no-underline fr:transition-opacity fr:active:opacity-pressed fr:aria-disabled:cursor-default";

/** A press on a part of a sheet that isn't the whole of it: a face, a status, a chip. */
export const PAPER_PART_CLASS = cn(
  "fr:max-w-full fr:cursor-pointer fr:border-0 fr:bg-transparent fr:p-0 fr:text-left fr:font-sans fr:transition-opacity fr:active:opacity-pressed",
  FOCUS_ON_PAPER_CLASS,
  REACH_CLASS,
);

/** The ring round the one that is open beside the list. */
export const PAPER_CURRENT_CLASS =
  "fr:ring-2 fr:ring-text fr:ring-offset-2 fr:ring-offset-pane";
