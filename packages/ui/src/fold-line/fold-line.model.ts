import type { SymbolName } from "../symbol/symbol.model";

export type FoldLineProps = {
  /** "Show 3 more", and what folds it away again once it is open. */
  label: string;
  /** Its recorded name: its label holds a count. */
  track: string;
  open: boolean;
  /** What it holds, where the arrow doesn't say: reminders. */
  symbol?: SymbolName;
  /** In web's sidebar. */
  small?: boolean;
  onPress: () => void;
};

export const foldSymbol = (open: boolean): SymbolName =>
  open ? "collapse" : "expand";
