import type { ReactNode } from "react";

export type ChatOffer = {
  id: string;
  /** `null` while it is read: its line is held. */
  name: string | null;
  /** Why it can't be taken: "Closed". */
  note?: string | null;
  /** What takes it, or gives it up. */
  end?: ReactNode;
};
export type ChatOffersProps = { offers: readonly ChatOffer[] };
export type ChatOffersComingProps = {
  /** What is being read, for a screen reader. */
  label: string;
  /** Which rows will land. */
  ids: readonly string[];
};

/** Every row but the first has a hairline over it. */
export const offerPicks = (at: number) =>
  ({ after: at ? "another" : undefined }) as const;
