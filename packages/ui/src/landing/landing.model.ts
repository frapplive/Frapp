import type { ComposerCard } from "@repo/chat-core/composer-card";

/** What lands, and what makes it land again. */
export type Lands = {
  card: ComposerCard;
  /** Changes with each new card and each Update: it pops again. */
  popKey: string;
};

/** The corners of what the ring goes round. */
export type LandingAround = "card" | "tile";
