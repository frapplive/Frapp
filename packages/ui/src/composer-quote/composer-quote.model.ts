import type { ComposerQuote } from "@repo/chat-core/composer-quote";

export type ComposerQuoteProps = {
  /** What it reads (`composerQuote`). */
  quote: ComposerQuote;
  /** Under an answer waiting to be posted: who will see what. */
  notes: readonly string[];
  /** Its own send is out, so its remove waits. */
  waits: boolean;
  onRemove: () => void;
};
