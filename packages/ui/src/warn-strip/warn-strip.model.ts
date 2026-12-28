import type { ReactNode } from "react";
import type { SymbolName } from "../symbol/symbol.model";

export type WarnStripProps = {
  symbol: SymbolName;
  lead: string;
  /** The one small button that answers it, for a role that may. */
  action?: ReactNode;
};
