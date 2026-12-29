import { requireOptionalNativeModule } from "expo";
import type { StoreRating } from "./store-rating-types";

/**
 * The store's own rating prompt, or `null` in a build made before
 * `expo-store-review` was added. The native module is asked for by name and
 * the package is never imported, because its entry throws in such a build,
 * and an over-the-air update reaches every build of the same version.
 */
export function storeRating(): StoreRating | null {
  return requireOptionalNativeModule<StoreRating>("ExpoStoreReview");
}
