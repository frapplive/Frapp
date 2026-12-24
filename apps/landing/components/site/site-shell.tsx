import { isValidElement } from "react";
import { landingAuthUrls } from "../../lib/auth-urls";
import { ClosingBand, FooterOnly } from "./closing-band";
import { SiteHeader } from "./site-header";

/**
 * Every page of the site: the nav, the page, and its ending. `ending` is the
 * closing band with the founding offer, the band without it (for a page that
 * already states the offer), the footer alone, or a page's own ending.
 *
 * `boards` pages are the ones still drawn as two fixed compositions
 * (`app/site.css`, `.page`). Home reflows, so it stands outside that frame, as
 * the nav and the ending do.
 */
export function SiteShell({
  children,
  ending = "closing",
  boards = true,
  mark,
}: {
  children: React.ReactNode;
  ending?: "closing" | "closing-no-offer" | "footer" | React.ReactElement;
  boards?: boolean;
  mark?: React.ReactNode;
}) {
  const { loginUrl, startUrl } = landingAuthUrls();
  return (
    <div className="site" id="top">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <SiteHeader loginUrl={loginUrl} startUrl={startUrl} mark={mark} />
      <main id="content" className={boards ? "page" : undefined}>
        {children}
      </main>
      {isValidElement(ending) ? (
        ending
      ) : ending === "footer" ? (
        <FooterOnly />
      ) : (
        <ClosingBand offer={ending === "closing"} />
      )}
    </div>
  );
}
