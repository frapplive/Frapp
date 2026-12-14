import "./globals.css";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { searchRobotsMetadata } from "@repo/validation/search-indexing";
import { PageviewTracker } from "../components/pageview-tracker";
import { HOME_DESCRIPTION, HOME_TITLE, SITE_URL } from "../lib/site";

/*
 * Figtree, the same vendored variable file the app loads. The site's display
 * lines are weight 300 and the mark is 800, so the whole axis is declared;
 * a narrower range would clamp both silently.
 */
const figtree = localFont({
  src: "../../../packages/theme/fonts/FigtreeVF.woff2",
  variable: "--font-figtree",
  weight: "300 900",
  display: "swap",
});

/*
 * The home `<head>`: a title and description that say what Frapp is for, in
 * the words people search with (#7939, `HOME_TITLE` in `lib/site.ts`). The
 * share card still draws the brand tagline (`spec/ui/brand-identity.md` §1),
 * so its alt says it; the page's own headline is the site's (`TAGLINE`).
 * Every page's canonical resolves against `metadataBase`, the served host.
 */
export const metadata: Metadata = {
  title: HOME_TITLE,
  description: HOME_DESCRIPTION,
  metadataBase: new URL(SITE_URL),
  // Listed in search since 2026-12-14 (#7939): the `landing` switch in
  // @repo/validation/search-indexing.mjs, which also drives the
  // `X-Robots-Tag` header in next.config.js. Off, every page says noindex.
  robots: searchRobotsMetadata("landing"),
  openGraph: {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    type: "website",
    url: "/",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Frapp. Ask your chapter anything." }],
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    images: ["/opengraph-image"],
  },
};

export const viewport: Viewport = {
  themeColor: "#0b0a0d",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={figtree.variable}>
      <body>
        <PageviewTracker />
        {children}
      </body>
    </html>
  );
}
