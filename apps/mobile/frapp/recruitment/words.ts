/**
 * Words the phone's Recruitment list says that web's page has no need of: the
 * Yours and Everyone views. Everything else comes from `@repo/hooks`' shared
 * words, which web says too.
 */
export const RECRUITMENT_LIST_WORDS = {
  yours: "Yours",
  everyone: "Everyone",
  /** Yours, for someone who has nobody. */
  noneYours: "No prospects are yours yet.",
} as const;
