import type { StatusSymbol } from "../routes.js";

/**
 * A status is a symbol, and its word is its name: said to a screen reader
 * and shown on hover. It is never drawn like a button. The word comes from
 * the server, which owns the glossary; none is typed here.
 */
export function StatusMark({ symbol, word }: { symbol: StatusSymbol; word: string }) {
  return <span className={`s ${symbol}`} role="img" aria-label={word} title={word} />;
}
