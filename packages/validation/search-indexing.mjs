/*
 * Whether search engines may list each site, one switch per surface.
 *
 * - `landing` (frapp.live) is listed since 2026-12-14: Paul's decision on
 *   #7939 to index the marketing site now, ahead of public launch.
 * - `web` (the app) stays hidden while Frapp is in testing (#4758, asked by
 *   Shawn 2026-11-13). Flip it to `true` at public launch.
 *
 * Each site reads its own switch in its root layout (`robots` metadata) and
 * its `next.config.js` (`X-Robots-Tag` header); the landing's `robots.ts`
 * reads it for the sitemap line. Nothing else needs to change.
 *
 * Off means every page says `noindex, nofollow` twice over: in its robots meta
 * tag, and in an `X-Robots-Tag` response header that also covers what has no
 * `<head>` (images, PDFs, the share card). Pages stay reachable by direct link.
 * A search engine reads either only on a page it may open, so a hidden site's
 * robots.txt has to let the search engines in: turned away, they can still list
 * the page's bare address.
 *
 * Plain JavaScript, not TypeScript under `src/`, because `next.config.js`
 * imports it and Node loads that file without a TypeScript step (the package's
 * "import" condition points at `src/*.ts`). Types: `search-indexing.d.mts`.
 */
export const SEARCH_INDEXING = Object.freeze({ landing: true, web: false });

const HIDDEN = Object.freeze({ index: false, follow: false });

function indexed(surface) {
  if (!Object.hasOwn(SEARCH_INDEXING, surface)) {
    throw new Error(`Unknown search-indexing surface: ${String(surface)}`);
  }
  return SEARCH_INDEXING[surface];
}

/**
 * A root layout's `robots` metadata. Next merges metadata by top-level key, so
 * this reaches every page below the layout that sets no `robots` of its own.
 */
export function searchRobotsMetadata(surface) {
  return indexed(surface) ? undefined : HIDDEN;
}

/** `next.config.js` `headers()` entries: an `X-Robots-Tag` on every path. */
export function searchIndexingHeaders(surface) {
  return indexed(surface)
    ? []
    : [
        {
          source: "/:path*",
          headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
        },
      ];
}
