/**
 * The words only the phone's components show. Everything both apps say is in
 * `@repo/validation` (`component-words.ts`), typed once; what is here
 * names a control web doesn't have.
 */
export const PHONE_WORDS = {
  /** The bar folded to one row: what brings its places back. */
  showPlaces: (here: string) => `${here}, show every place`,
} as const;
