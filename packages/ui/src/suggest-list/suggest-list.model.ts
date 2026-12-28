import type { ReactElement } from "react";
import type { OptionSaid } from "../menu-row/menu-row.model";
import type { SymbolName } from "../symbol/symbol.model";

/** What stands before a row's name. */
export type SuggestLead<Photo = string> =
  | {
      face: {
        src?: Photo | null;
        tint?: { fill: string; text: string } | null;
      };
    }
  | {
      symbol: SymbolName;
      /** Its own color: a role's. */
      tint?: string;
    };

export type SuggestRow<Photo = string> = Pick<
  OptionSaid,
  "label" | "detail" | "quiet" | "after" | "late"
> & {
  key: string;
  lead?: SuggestLead<Photo>;
  /** The name drawn as a mark of its own. */
  wordmark?: ReactElement;
  /** A line over it, from the rows of another kind before. */
  ruled?: boolean;
};

export type SuggestListProps<Photo = string> = {
  /** What a screen reader calls it. */
  label: string;
  rows: readonly SuggestRow<Photo>[];
  /** Which of `rows`, by its place. */
  onPick: (index: number) => void;
};
