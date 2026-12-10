import { landingAuthUrls } from "../../lib/auth-urls";
import { ClosingBand, FooterOnly } from "./closing-band";
import { SiteNav } from "./site-nav";

/**
 * Every page of the site: the nav, the page, and its ending. `ending` is the
 * closing band with the founding offer, the band without it (for a page that
 * already states the offer), or the footer alone.
 */
export function SiteShell({
  children,
  ending = "closing",
  barWidth,
}: {
  children: React.ReactNode;
  ending?: "closing" | "closing-no-offer" | "footer";
  barWidth?: number;
}) {
  const { loginUrl } = landingAuthUrls();
  return (
    <div className="page" id="top">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <SiteNav loginUrl={loginUrl} barWidth={barWidth} />
      <main id="content">{children}</main>
      {ending === "footer" ? <FooterOnly /> : <ClosingBand offer={ending === "closing"} />}
    </div>
  );
}
