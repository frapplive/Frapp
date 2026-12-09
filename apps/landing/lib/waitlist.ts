import { WAITLIST_DETAILS_INVALID_CODE } from "@repo/validation";
import { SITE_VERSION } from "./site";

/*
 * The waitlist form's calls to the API (#7520): `POST /v1/waitlist` with the
 * email and the site's version, which answers with a token, then
 * `POST /v1/waitlist/details` with that token and the optional school and
 * chapter. The token is the only way to add details to a sign-up, so it is
 * kept in this browser's storage and nowhere else.
 */

const LOCAL_API_URL = "http://localhost:3001";
const TOKEN_KEY = "frapp.waitlist.token";

/**
 * The API origin. `NEXT_PUBLIC_API_URL` is inlined at build; a production
 * build without the production API fails in `next.config.js`, so the local
 * fallback can only reach a laptop or CI build.
 *
 * The deployed value is Infisical's `${API_URL}`, which ends in `/v1`
 * (`https://api.frapp.live/v1`), as the web app's SDK base URL does. A
 * trailing `/v1` is dropped here, as `normalizeApiBaseUrl` in
 * `@repo/api-sdk` drops it for web, so the form never posts to
 * `/v1/v1/waitlist`: on 2026-12-09 it did, every production join 404'd, and
 * the form said "That didn't go through".
 */
export function waitlistApiUrl(raw = process.env.NEXT_PUBLIC_API_URL): string {
  const value = raw?.trim();
  const base = (value ? value : LOCAL_API_URL).replace(/\/+$/, "");
  return base.endsWith("/v1") ? base.slice(0, -"/v1".length) : base;
}

export type JoinResult =
  | { ok: true; token: string }
  | { ok: false; reason: "invalid" | "busy" | "failed" };

/** Adds an email to the waitlist. Never throws. */
export async function joinWaitlist(
  email: string,
  fetchImpl: typeof fetch = fetch,
): Promise<JoinResult> {
  try {
    const res = await fetchImpl(`${waitlistApiUrl()}/v1/waitlist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), siteVersion: SITE_VERSION }),
    });
    if (res.status === 400) return { ok: false, reason: "invalid" };
    if (res.status === 429) return { ok: false, reason: "busy" };
    if (!res.ok) return { ok: false, reason: "failed" };
    const body = (await res.json()) as { token?: unknown };
    if (typeof body.token !== "string" || !body.token) {
      return { ok: false, reason: "failed" };
    }
    return { ok: true, token: body.token };
  } catch {
    return { ok: false, reason: "failed" };
  }
}

export type WaitlistDetails = { school: string; organization: string };

/**
 * Saves the school and chapter. A blank field is left out, which the API
 * keeps as it is: `/joined` starts empty on every visit, so sending a blank as
 * `null` would clear what an earlier visit saved.
 */
export async function saveWaitlistDetails(
  token: string,
  details: WaitlistDetails,
  fetchImpl: typeof fetch = fetch,
): Promise<"saved" | "expired" | "failed"> {
  const filled = (value: string) => (value.trim() ? value.trim() : undefined);
  try {
    const res = await fetchImpl(`${waitlistApiUrl()}/v1/waitlist/details`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        school: filled(details.school),
        organization: filled(details.organization),
      }),
    });
    if (res.ok) return "saved";
    if (res.status === 400) {
      // Only a token no sign-up holds means "join again"; any other 400 is a
      // field the page should have stopped, so it reads as a plain failure.
      const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
      if (body?.code === WAITLIST_DETAILS_INVALID_CODE) return "expired";
    }
    return "failed";
  } catch {
    return "failed";
  }
}

/** The words shown under the form when a join does not go through. */
export const JOIN_ERRORS: Record<Exclude<JoinResult, { ok: true }>["reason"], string> = {
  invalid: "That email doesn't look right.",
  busy: "Too many tries from here. Try again in a few minutes.",
  failed: "That didn't go through. Try again.",
};

/** Keeps the token for `/joined`; `false` when the browser refuses storage. */
export function storeWaitlistToken(token: string): boolean {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch {
    // Storage off (some private modes): the join stands, and the form leaves
    // out the link to the details step, which could not find the sign-up.
    return false;
  }
}

export function readWaitlistToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
