export const WAITLIST_REPOSITORY = 'WAITLIST_REPOSITORY';

/** What joining did: a new row, or an address already on the list. */
export interface JoinWaitlistResult {
  id: string;
  created: boolean;
}

/**
 * A details save. A field left `undefined` is left as it is; `null` clears it
 * (a first-join token only; a rejoin token never clears or changes anything).
 */
export interface WaitlistDetailsPatch {
  school?: string | null;
  organization?: string | null;
}

/** The marketing site's chapter waitlist (#7520), `waitlist_signups`. */
export interface IWaitlistRepository {
  /**
   * Adds the address with `tokenHash` as its edit token. When the address is
   * already on the list, `tokenHash` becomes its rejoin token instead, and
   * nothing else about the row changes.
   */
  join(input: {
    email: string;
    siteVersion: string;
    tokenHash: string;
  }): Promise<JoinWaitlistResult>;
  /** Records that the confirmation mail went out. */
  markConfirmationSent(id: string): Promise<void>;
  /**
   * Saves the details on the row this token hash belongs to: the first
   * join's token sets them as given; a rejoin token only fills ones still
   * empty. `false` when no row holds the hash.
   */
  saveDetails(tokenHash: string, patch: WaitlistDetailsPatch): Promise<boolean>;
}
