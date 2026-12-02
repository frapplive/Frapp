/**
 * The words only the phone's components show. Everything both apps say is in
 * `@repo/validation` (`component-words.ts`), typed once (P6.5); what is here
 * names a control web doesn't have.
 */
export const PHONE_WORDS = {
  /** The tab bar's plus. */
  plus: "New",
  /** The link that closes a sheet with a title ("Sort by", "Status"). */
  done: "Done",
} as const;
