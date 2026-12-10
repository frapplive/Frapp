import "./globals.css";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SEARCH_ROBOTS_METADATA } from "@repo/validation/search-indexing";
import { PageviewTracker } from "../components/pageview-tracker";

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

const description =
  "Frapp is a chat app for your chapter, with channels and direct messages. What gets said there turns into events, tasks and answers.";

/*
 * The home `<head>` carries the brand tagline (`spec/ui/brand-identity.md`
 * §1), written out three times so the naming check can pin each one; the
 * page's own headline is the site's (`TAGLINE` in `lib/site.ts`).
 */
export const metadata: Metadata = {
  title: "Frapp. Ask your chapter anything.",
  description,
  metadataBase: new URL("https://frapp.live"),
  // Hidden from search while Frapp is in testing (#4758): one switch,
  // `SEARCH_INDEXING_ENABLED` in @repo/validation/search-indexing.mjs, which
  // also sets an `X-Robots-Tag` header in next.config.js.
  robots: SEARCH_ROBOTS_METADATA,
  openGraph: {
    title: "Frapp. Ask your chapter anything.",
    description,
    type: "website",
    url: "https://frapp.live",
    images: [{ url: "/opengraph-image", width: 1200, height: 630, alt: "Frapp. Ask your chapter anything." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Frapp. Ask your chapter anything.",
    description,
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
