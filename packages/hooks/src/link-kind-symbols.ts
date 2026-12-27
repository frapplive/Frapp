import type { SymbolName } from "@repo/theme/symbols";
import type { FrappLinkKind } from "@repo/validation";

/** The symbol each kind of link wears, where it isn't a file with its own. */
export const LINK_KIND_SYMBOLS: Record<FrappLinkKind, SymbolName> = {
  link: "link",
  document: "document",
  minutes: "minutes",
  event: "event",
  message: "message",
};
