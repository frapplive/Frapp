import type { MetadataRoute } from "next";
import { SEARCH_INDEXING } from "@repo/validation/search-indexing";
import { SITE_URL } from "../lib/site";

/*
 * Crawling is allowed whether or not the site is listed (the `landing` switch
 * in @repo/validation/search-indexing.mjs). While it is off, the hiding is the `noindex`
 * robots meta tag and header, and a crawler only reads those on a page it may
 * fetch: a disallow here would keep any page already in the index listed, as
 * a bare URL, until someone files a removal by hand.
 *
 * The sitemaps are advertised only while the site is listed: this site's own,
 * which always builds, and the one Mintlify serves for the help pages under
 * `/help` (`vercel.json`). Crawlers read robots.txt only at the root of a host,
 * so the help pages' own `/help/robots.txt` tells them nothing.
 *
 * No dynamic API is read, so Next prerenders this at build time.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
      },
    ],
    ...(SEARCH_INDEXING.landing
      ? {
          sitemap: [
            `${SITE_URL}/sitemap.xml`,
            `${SITE_URL}/help/sitemap.xml`,
          ],
        }
      : {}),
  };
}
