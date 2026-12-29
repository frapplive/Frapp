export const APP_SIGN_IN_PROVIDER = 'APP_SIGN_IN_PROVIDER';

/** What an app asks for, read before the member answers. */
export interface AppSignInRequest {
  clientId: string;
  /** Where the member goes back to: who the app is. */
  callback: string;
  scopes: string[];
}

/**
 * An app asking to sign a member in, held by Supabase Auth's OAuth server
 * (#8039). Every call carries the member's own token: Auth answers only the
 * member the request is for. `null` means the request is over: unknown,
 * expired, or already answered.
 */
export interface IAppSignInProvider {
  /**
   * Auth answers a client the member has already approved by itself, so
   * opening one of those gives the address to go to in place of a request.
   */
  open(
    requestId: string,
    memberToken: string,
  ): Promise<AppSignInRequest | { redirectUrl: string } | null>;
  /** The address the member goes back to, whichever way they answered. */
  answer(
    requestId: string,
    memberToken: string,
    approve: boolean,
  ): Promise<string | null>;
  /** The clients the member has approved. */
  approvedClientIds(memberToken: string): Promise<string[]>;
  /** Takes an approval back, which signs that client out. */
  revoke(clientId: string, memberToken: string): Promise<void>;
}
