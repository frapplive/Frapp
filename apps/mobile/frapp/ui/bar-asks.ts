import type { ReactNode } from "react";
import type { BarMain } from "./bar-main";
import type { BarFact, BarOption, BarSearch } from "./bar-middle";

/**
 * What a screen asks of the bar (`Screen`'s `bar`). An opened page always
 * has its way back, so one with nothing else to do passes nothing.
 */
export type BarAsks = {
  /** The one thing most visits come to do, or a form's commit. */
  main?: BarMain | null;
  /** Where Back goes, when the page knows: "Calendar" reads "Back to Calendar". */
  backTo?: string;
  /** What Back does, for a page with work to lose. Back by default. */
  onBack?: () => void;
  /** The page is changing something: Cancel, in Back's place. */
  onCancel?: () => void;
  /** The page's own search, in the place of the line that asks. */
  search?: BarSearch | null;
  /** A fact beside the commit: "38 of 50 here". */
  fact?: BarFact | null;
  /** What else can be answered beside the main button. */
  options?: readonly BarOption[];
  /** Something of the page's own, in the bar's whole middle: the recorder. */
  holds?: ReactNode;
};
