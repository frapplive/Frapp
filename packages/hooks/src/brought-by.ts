import { TENANT_SLUG_PATTERN } from "@repo/validation";

/**
 * Which chapter's link brought this browser to Frapp (`/from/<slug>`, #8877),
 * kept from that visit through signing up until a chapter is started. Web
 * only: the phone app has no such link, and no `document` either.
 */
export const BROUGHT_BY_COOKIE = "frapp_brought_by";

/** Long enough to talk it over with the officers. */
export const BROUGHT_BY_SECONDS = 30 * 24 * 60 * 60;

export function broughtBy(): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const kept = document.cookie
    .split("; ")
    .find((one) => one.startsWith(`${BROUGHT_BY_COOKIE}=`))
    ?.slice(BROUGHT_BY_COOKIE.length + 1);
  return kept && TENANT_SLUG_PATTERN.test(kept) ? kept : null;
}

/** It counts once: this person's next chapter wasn't brought in by it. */
export function forgetBroughtBy(): void {
  if (broughtBy() === null) return;
  document.cookie = `${BROUGHT_BY_COOKIE}=; Path=/; Max-Age=0`;
}
