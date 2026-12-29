import type { StoreRating } from "./store-rating-types";

/** Web and tests have no store to rate Frapp in (`store-rating.native.ts`). */
export function storeRating(): StoreRating | null {
  return null;
}
