/**
 * The last-known chapter accent, remembered so the **first paint** of a cold
 * load is the chapter's colour rather than Signet's house gold.
 *
 * ## The defect this exists for
 *
 * `signet.css` bakes the house default into the accent slot — `--primary:
 * #DDB844` and its six siblings, the `#DDB844` seed run through
 * `deriveChapterPalette` exactly as a chapter with no accent of its own resolves
 * (`spec/ui/design-system/accent-engine.md` §3). Those values are in the
 * stylesheet, so they paint the instant the `<head>` CSS lands. A chapter that
 * *has* an accent only gets it from `use-chapter-theme.ts`, which reads
 * `useCurrentChapter` — a `GET /v1/chapters/current`. Between those two
 * moments the shell is painted in another chapter's gold: hydrate, resolve the
 * Supabase session, resolve the chapter store, issue the request, wait for the
 * round trip. House gold is not a neutral skeleton colour, it is a **different
 * chapter's brand**, and `accent-engine.md` §3 is explicit that a no-accent
 * chapter resolves to exactly that palette — so the flash is not "loading", it
 * is a wrong answer displayed confidently.
 *
 * ## Why a cookie, and not IndexedDB
 *
 * The obvious shape is the one [#2227](https://github.com/pdcarlson/Frapp/issues/2227)
 * built for chat: a keyed Dexie database read on mount. It cannot work here,
 * for two independent reasons.
 *
 * 1. **IndexedDB is asynchronous, and this has to beat first paint.** A Dexie
 *    read resolves some frames *after* the stylesheet has already painted the
 *    house default — it would shorten the flash, not remove it. The repo has
 *    already made this exact call once and written down why:
 *    `components/layout/nav-collapse.ts` keeps the nav's collapsed state in a
 *    cookie precisely because "the server would render 240px, the client would
 *    correct to 56px after hydration, and every route would open with a visible
 *    jump". Swap the widths for colours and it is this defect. A cookie is
 *    readable by the `(dashboard)` layout, which is already an async server
 *    component, so the value is in the markup **before the browser paints at
 *    all** — zero async hops, not fewer.
 * 2. **Dexie must not reach the shell path.** `lib/chat/first-chunk-wipe.ts`
 *    exists as a separate module for exactly this: Dexie lives in the chat
 *    chunk, and a static import from a shell-path module would move it onto the
 *    floor `spec/ui/resilience/performance-budgets.md` measures for `/settings`,
 *    `/points` and every other route. The accent applies shell-wide, so a
 *    Dexie-backed accent cache would be that regression.
 *
 * So this is a cookie, carrying seven hex strings and the scope they belong to.
 * Measured on the wire, with two UUID ids: **187 bytes of JSON, 295
 * URL-encoded, 317 including the cookie name** — the encoded figure is the one
 * that matters, because that is what rides on every request to the Next origin
 * (the API is a different origin and never sees it). It buys a
 * `GET /v1/chapters/current` round trip's worth of wrong-coloured paint per
 * cold load. An eighth token would add ~30 encoded bytes, and a chapter name or
 * crest URL far more — which is the budget this stays inside by caching the
 * accent slot and nothing else.
 *
 * ## Keying is the boundary, not the clearing
 *
 * `spec/ui/resilience/caching.md` settles the argument the first-chunk cache
 * had to make, and this row is built to the same rule: it carries the
 * **Supabase auth uid + chapter id it was written under**, and the server reads
 * it as a lookup at the scope the request's own access token names
 * (`lib/theme/server-accent.ts`). A row written for another member or another
 * chapter is not merely ignored — there is no scope under which it is returned.
 * {@link clearCachedAccent} runs beside `wipeFirstChunkCache()` on the same two
 * identity events, and that is hygiene on top of the key, not the guarantee.
 *
 * `userId` is the auth uid (the JWT subject), not `users.id`, for the reason
 * `first-chunk-cache.ts` gives: `multi-tenancy.md` keys the account-swap drop
 * on the auth uid, and the uid is readable from the local session where
 * `users.id` is a `GET /v1/users/me` round trip — a first-paint cache that had
 * to wait on the network for its own key would have nothing left to win.
 *
 * ## One scope, not a map of them
 *
 * Only the current scope is kept. A member who alternates between two chapters
 * therefore pays one flash per switch — which is the trade
 * `spec/behavior/multi-tenancy.md` already asks for ("a chapter switch drops
 * the outgoing chapter's data") and the same conservative side the chat read
 * cache takes. It also keeps the cookie at one entry, which matters when every
 * request to the origin carries it.
 */

/** Not `httpOnly`: the client writes it, and it carries no secret — see below. */
export const ACCENT_COOKIE = "signet_chapter_accent";

/** Lets the client find the server-rendered element to retire it. */
export const ACCENT_CACHE_STYLE_ID = "signet-accent-cache";

/** The attribute on that element the client compares against the live chapter. */
export const ACCENT_CACHE_CHAPTER_ATTR = "data-chapter";

/**
 * Drop the row **and disown the rule already in this document**.
 *
 * Called beside `wipeFirstChunkCache()` on the two identity events that drop
 * every other cache (`lib/providers/frapp-client-provider.tsx`).
 *
 * For the cookie, this is hygiene rather than the boundary: `server-accent.ts`
 * will not serve a row to a scope it was not written under whether or not this
 * ran, which matters because the events that call it are followed by a
 * navigation moments later. Expiry rather than `document.cookie = ""`: a cookie
 * has no delete verb, and an empty value would still be *sent*, then parsed,
 * then rejected — the same outcome by a longer route, and a row that looks
 * present to anything reading the jar.
 *
 * For the rendered rule it **is** the boundary, and that half is not optional.
 * The `<style>` the layout emitted was rendered for the identity the request
 * carried, and it keeps painting until something says otherwise — a cookie
 * clear does nothing to a rule already in the DOM. The case that makes this
 * load-bearing is a cross-tab sign-in: member B signs in in another tab with no
 * chapter of their own, auth-js broadcasts it, this tab's store goes `null`,
 * the live inline palette is stripped — and the previous member's chapter
 * accent, sitting in this rule, becomes the only accent source on screen. That
 * is the cross-tenant paint the keying is supposed to make impossible, arriving
 * by a route the keying cannot see.
 *
 * Disowning is done by **removing the chapter attribute**, not by deleting the
 * element: the element is React's (see `use-chapter-theme.ts`), and an
 * attribute React will rewrite on its next render of this component is exactly
 * the right lifetime. A rule with no chapter is nobody's and stays disabled; a
 * later server render re-stamps the attribute, and that render has already
 * re-read the cache under the *new* identity, so re-enabling it is correct.
 */
export function clearCachedAccent(): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    `${ACCENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  const rendered = document.getElementById(ACCENT_CACHE_STYLE_ID);
  if (rendered instanceof HTMLStyleElement) {
    rendered.removeAttribute(ACCENT_CACHE_CHAPTER_ATTR);
    // Set directly as well as via the attribute, so the rule stops applying on
    // this tick rather than on whichever render happens to come next.
    rendered.media = "not all";
  }
}
