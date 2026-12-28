import type { ReactNode } from "react";
import type { BarMain } from "../bar-main/bar-main.phone";
import type {
  BarFact,
  BarOption,
  BarSearch,
} from "../bar-middle/bar-middle.phone";

/**
 * What a screen asks of the bar (`Screen`'s `bar`). An opened page always
 * has its way back, so one with nothing else to do passes nothing. Back is
 * at the page's top left (`WayBackPlace`); only Cancel is in the bar.
 */
export type BarAsks = {
  /** The one thing most visits come to do, or a form's commit. */
  main?: BarMain | null;
  /** Where Back goes, when the page knows: "Calendar" reads "Back to Calendar". */
  backTo?: string;
  /**
   * What Back does, when it isn't going back. One given by a tab's own screen
   * (your Points, inside Profile) gives that screen Back too.
   */
  onBack?: () => void;
  /** The page is changing something: Cancel in the bar, and no Back. */
  onCancel?: () => void;
  /**
   * Asked before Back, or the bar's line going to a tab, takes this page
   * away with work on it (`useUnsavedGuard`'s `attempt`).
   */
  guard?: (leave: () => void) => void;
  /** The page's own search, in the place of the line that asks. */
  search?: BarSearch | null;
  /** A fact beside the commit: "38 of 50 here". */
  fact?: BarFact | null;
  /** What else can be answered beside the main button. */
  options?: readonly BarOption[];
  /** Something of the page's own, in the bar's whole middle: the recorder. */
  holds?: ReactNode;
};

/** Whether a tab's own screen is one to come back from, as an opened page is. */
export const leavesItself = ({ onBack, onCancel }: BarAsks) =>
  onBack !== undefined || onCancel !== undefined;
