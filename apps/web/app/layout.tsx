import type { Metadata } from "next";
import localFont from "next/font/local";
import { searchRobotsMetadata } from "@repo/validation/search-indexing";
import { CurrentAppRoot } from "./current-app-root";

/*
 * Figtree is Frapp's typeface (brand-identity.md §3 — Geist is explicitly
 * rejected). One variable file, declared over the weights it holds (300 to
 * 900). The current app sets type at 400, 600 and 700 only (foundations.md
 * §7), so it draws as before; the new tree also uses 300 for display titles
 * and 500 (`@repo/theme/tokens`, #6444), which a narrower range would
 * silently clamp to 400 and 700.
 */
const figtree = localFont({
  src: "../../../packages/theme/fonts/FigtreeVF.woff2",
  variable: "--font-figtree",
  weight: "300 900",
  display: "swap",
});

/*
 * One title template, so no route spells the product name itself.
 *
 * Seventeen routes carried `"<Page> — Signet"` as a literal, which is two
 * defects in one string. The em dash breaks the web surface's no-em-dash lock
 * (`spec/ui/web-dashboard/README.md` § No em dashes in product copy) on copy a
 * member reads in the tab strip; `·` is the separator the framework board uses throughout its own
 * chrome ("Start a chapter · 1 of 3", "$3 per member / month · 42 members").
 * And seventeen copies of a brand name is seventeen places for it to drift —
 * `/no-access` shipped a stale product name in its title ("No access — Frapp",
 * while the product was named Signet) until the #920 slice corrected that one
 * by hand, which is the whole argument for spelling it once. The rename from
 * Signet to Frapp then took only a change to the two strings below, and
 * `scripts/ci/__tests__/frapp-naming.test.mjs` pins them.
 *
 * The default was `"Signet Admin Dashboard"`. It is the only string in the
 * product that calls this surface an admin dashboard, and it is wrong on the
 * greenfield: `nav-config.ts` gates Admin behind a permission and everything
 * above it — Chat, Events, Tasks, Points, Directory — is a member
 * surface. The signed-out frame's header renders the product as the plain
 * name (`components/auth/auth-frame.tsx`), so the default agrees with it.
 */
export const metadata: Metadata = {
  title: {
    default: "Frapp",
    template: "%s · Frapp",
  },
  description: "Ask your chapter anything.",
  // Hidden from search while Frapp is in testing (#4758): the `web` switch in
  // @repo/validation/search-indexing.mjs, which also sets an `X-Robots-Tag`
  // header in next.config.js. robots.txt lets the search engines in to read
  // it, and turns every other crawler away.
  robots: searchRobotsMetadata("web"),
  // Chrome on an iPhone turns any address in a page's text into its own link,
  // and reads a label and the value beside it as one word: "School email" by
  // "sam@school.edu" linked to "emailsam@school.edu" (#9091). A link to an
  // address is always ours.
  formatDetection: { email: false },
};

/*
 * This layout holds only what both apps share: the document and the
 * typeface. The current app's providers, connection pill and toaster mount
 * through `CurrentAppRoot`, which stands aside for the new Frapp
 * (`app/(frapp)`), and its stylesheet is imported by each of its own
 * layouts, so neither reaches a page of the new tree, which has its own root
 * (#6447, `spec/ui/cutover.md`).
 */
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={figtree.variable}>
      <body className="font-sans antialiased">
        <CurrentAppRoot>{children}</CurrentAppRoot>
      </body>
    </html>
  );
}
