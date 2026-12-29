/** What `expo-store-review`'s native module answers. */
export interface StoreRating {
  /**
   * False in TestFlight, where Apple shows nothing. On Android it only says
   * that the Play Store is there.
   */
  isAvailableAsync: () => Promise<boolean>;
  /**
   * Asks the store to show its prompt. It never says whether the prompt
   * showed or what was rated, and throws when no screen is in front.
   */
  requestReview: () => Promise<void>;
}
