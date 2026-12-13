import { createPublicKey, verify, type JsonWebKeyInput, type KeyObject } from "node:crypto";

/**
 * Checks a Google-signed identity token (#7512): what the API's Cloud Run
 * service sends with its speed report, minted by the metadata server for the
 * console's address with `format=full`, so it names the service's account.
 *
 * The token is let in only when Google's signature checks (RS256 against
 * Google's published keys), it was issued by Google, for this console's
 * address, has not expired, and names a verified account. Which account may
 * send which environment is the caller's check (api-speed.ts
 * `RUNTIME_ACCOUNTS`). Nothing is stored: there is no shared secret to keep.
 *
 * Google's keys are read from `CERTS_URL` and kept for as long as Google's
 * answer says (an hour when it says nothing); a token signed with a key not
 * among them reads them again, at most once a minute, so a stranger's made-up
 * key id cannot make the console ask Google on every request.
 */

export const CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
/** How far the two clocks may drift. */
const SKEW_MS = 60_000;
const KEYS_KEPT_MS = 3_600_000;
const KEYS_AGAIN_MS = 60_000;
const TIMEOUT_MS = 5_000;
/** A Google identity token is about a kilobyte; anything this long is not one. */
const MOST_TOKEN = 8_192;

export interface Identity {
  email: string;
}

/** Who sent a token, or null when it is not one this console takes, with why (never the token). */
export type IdentityCheck = (token: string) => Promise<{ identity: Identity } | { refused: string }>;

const decode = (part: string): unknown => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function googleIdentity(audience: string, fetchImpl: typeof fetch = fetch, now: () => Date = () => new Date()): IdentityCheck {
  let keys: Map<string, KeyObject> = new Map();
  let keptUntil = 0;
  let readAt = Number.NEGATIVE_INFINITY;
  let reading: Promise<void> | null = null;

  async function readKeys(): Promise<void> {
    readAt = now().getTime();
    const response = await fetchImpl(CERTS_URL, { redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Google's keys answered ${response.status}`);
    const body = (await response.json()) as { keys?: (JsonWebKeyInput["key"] & { kid?: string; kty?: string })[] };
    const next = new Map<string, KeyObject>();
    for (const jwk of body.keys ?? []) {
      if (typeof jwk.kid !== "string" || jwk.kty !== "RSA") continue;
      next.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
    }
    const maxAge = /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1];
    keys = next;
    keptUntil = readAt + (maxAge ? Math.min(Number(maxAge) * 1_000, 6 * KEYS_KEPT_MS) : KEYS_KEPT_MS);
  }

  async function keyFor(kid: string): Promise<KeyObject | undefined> {
    const stale = now().getTime() >= keptUntil;
    const unknown = !keys.has(kid) && now().getTime() - readAt >= KEYS_AGAIN_MS;
    if (stale || unknown) {
      reading ??= readKeys().finally(() => {
        reading = null;
      });
      try {
        await reading;
      } catch (error) {
        if (!keys.size) throw error;
        // Keys still kept from before serve until Google answers again, which is asked at most once a minute.
        keptUntil = Math.max(keptUntil, now().getTime() + KEYS_AGAIN_MS);
      }
    }
    return keys.get(kid);
  }

  return async (token) => {
    if (token.length > MOST_TOKEN) return { refused: "not a token" };
    const parts = token.split(".");
    if (parts.length !== 3) return { refused: "not a token" };
    const [head, body, signature] = parts as [string, string, string];
    let header: unknown;
    let claims: unknown;
    try {
      header = decode(head);
      claims = decode(body);
    } catch {
      return { refused: "not a token" };
    }
    // Either part may decode to anything JSON allows (`null`, a number, a list): only objects go further.
    if (!isObject(header) || !isObject(claims) || header.alg !== "RS256" || typeof header.kid !== "string") return { refused: "not a Google token" };
    let key: KeyObject | undefined;
    try {
      key = await keyFor(header.kid);
    } catch (error) {
      return { refused: `Google's keys could not be read: ${(error as Error).message}` };
    }
    if (!key) return { refused: "an unknown signing key" };
    if (!verify("RSA-SHA256", Buffer.from(`${head}.${body}`), key, Buffer.from(signature, "base64url"))) return { refused: "the signature" };
    const at = now().getTime();
    if (typeof claims.iss !== "string" || !ISSUERS.has(claims.iss)) return { refused: "its issuer" };
    if (claims.aud !== audience) return { refused: "its audience" };
    if (typeof claims.exp !== "number" || claims.exp * 1_000 + SKEW_MS < at) return { refused: "expired" };
    if (typeof claims.iat === "number" && claims.iat * 1_000 - SKEW_MS > at) return { refused: "issued in the future" };
    if (claims.email_verified !== true || typeof claims.email !== "string") return { refused: "no verified account" };
    return { identity: { email: claims.email } };
  };
}
