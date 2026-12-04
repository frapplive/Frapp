/**
 * GitHub sign-in through the console's own Supabase project, spoken to over
 * plain HTTPS: the two Supabase Auth endpoints a server-side sign-in needs,
 * and no client library. Supabase holds the GitHub app's secret and does the
 * exchange with GitHub; this server never sees that secret.
 */

export interface SupabaseAuth {
  supabaseUrl: string;
  publishableKey: string;
  fetchImpl?: typeof fetch;
}

/** Where the browser goes to start a GitHub sign-in that returns to `redirectTo`. */
export function authorizeUrl(supabaseUrl: string, redirectTo: string, codeChallenge: string): string {
  const url = new URL("/auth/v1/authorize", supabaseUrl);
  url.searchParams.set("provider", "github");
  url.searchParams.set("redirect_to", redirectTo);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "s256");
  return url.toString();
}

export interface ExchangedSession {
  /** Supabase's own session for the person, used once to sign it out again. */
  accessToken: string;
  /** GitHub's token for the person, used once to ask GitHub who they are. */
  providerToken: string;
}

/** Trades the code Supabase sent back for the person's tokens. Throws when Supabase refuses it. */
export async function exchangeCode(auth: SupabaseAuth, code: string, verifier: string): Promise<ExchangedSession> {
  const url = new URL("/auth/v1/token", auth.supabaseUrl);
  url.searchParams.set("grant_type", "pkce");
  const response = await (auth.fetchImpl ?? fetch)(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: auth.publishableKey },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Supabase refused the sign-in code (HTTP ${response.status}).`);
  const body = (await response.json()) as { access_token?: unknown; provider_token?: unknown };
  if (typeof body.access_token !== "string" || !body.access_token) {
    throw new Error("Supabase returned no session for the sign-in code.");
  }
  if (typeof body.provider_token !== "string" || !body.provider_token) {
    throw new Error("Supabase returned no GitHub token, so the account cannot be checked.");
  }
  return { accessToken: body.access_token, providerToken: body.provider_token };
}

/**
 * Ends the Supabase session. The console keeps a session of its own and has
 * no further use for Supabase's, so none is left behind for an account that
 * was refused. Best effort: a failure here signs nobody in.
 */
export async function endSupabaseSession(auth: SupabaseAuth, accessToken: string): Promise<void> {
  const url = new URL("/auth/v1/logout", auth.supabaseUrl);
  try {
    await (auth.fetchImpl ?? fetch)(url, {
      method: "POST",
      headers: { apikey: auth.publishableKey, Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // Its tokens are dropped here either way.
  }
}
