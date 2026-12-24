import type { MetadataRoute } from "next";

/**
 * The app has nothing to list in search, and it says so with `noindex` on every
 * response (the `web` switch in @repo/validation/search-indexing.mjs). A search
 * engine reads that only on a page it may open. Turned away here, it can still
 * list the page, as a bare address, because a page elsewhere links to it. So
 * the search engines may open every page.
 *
 * Every other crawler is turned away, because each page it opens costs a server
 * render and a proxy run, billed as Vercel Fluid Active CPU.
 *
 * No dynamic API is read, so Next prerenders this at build time and serving it
 * runs no function.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: ["Googlebot", "Bingbot"], allow: "/" },
      // Except the app-link files (#4002, `lib/app-links.ts`), which Apple and
      // Google fetch to let an invite link open the app, and the invite page
      // with its picture (`/join`, `/join-card`), which a chat app fetches to
      // draw a shared link's preview (#6562).
      { userAgent: "*", allow: ["/.well-known/", "/join"], disallow: "/" },
    ],
  };
}
