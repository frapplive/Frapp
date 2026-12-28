import type { ReactNode } from "react";

export type ChatOffer = {
  id: string;
  name: string;
  /** Why it can't be taken: "Closed". */
  note?: string | null;
  /** What takes it, or gives it up. */
  end?: ReactNode;
};
export type ChatOffersProps = { offers: readonly ChatOffer[] };

/** Every row but the first has a hairline over it. */
export const offerPicks = (at: number) =>
  ({ after: at ? "another" : undefined }) as const;
