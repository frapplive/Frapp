export const WAITLIST_REPOSITORY = 'WAITLIST_REPOSITORY';

/** What joining did: a new row, or an address already on the list. */
export interface JoinWaitlistResult {
  id: string;
  created: boolean;
}

/** The marketing site's chapter waitlist (#6138), `waitlist_signups`. */
export interface IWaitlistRepository {
  /**
   * Adds the address, or, when it is already on the list, only replaces its
   * edit token hash. Never changes an existing row's school, organization or
   * site version.
   */
  join(input: {
    email: string;
    siteVersion: string;
    editTokenHash: string;
  }): Promise<JoinWaitlistResult>;
  /** Records that the confirmation mail went out. */
  markConfirmationSent(id: string): Promise<void>;
  /**
   * Sets the school and organization on the row whose edit token hash this
   * is. `false` when no row has it.
   */
  saveDetails(input: {
    editTokenHash: string;
    school: string | null;
    organization: string | null;
  }): Promise<boolean>;
}
