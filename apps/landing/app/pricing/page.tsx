import type { Metadata } from "next";
import words from "../../components/building/words.module.css";
import { ExecBoard } from "../../components/pricing/exec-board";
import { Gym } from "../../components/pricing/gym";
import { Lobby } from "../../components/pricing/lobby";
import { Night } from "../../components/pricing/night";
import { SchoolYear } from "../../components/pricing/school-year";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { PRICE_LINE, ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Frapp pricing for fraternity and sorority chapters",
  description: `What Frapp costs a fraternity or sorority chapter. ${PRICE_LINE}.`,
  path: ROUTES.pricing,
});

/**
 * The Pricing page (#8871, `spec/ui/landing/README.md` § Pricing), in the same
 * campus building as Home. Everybody drawn in it is made up.
 */
export default function PricingPage() {
  const { startUrl } = landingAuthUrls();
  return (
    <SiteShell boards={false} ending={<Night startUrl={startUrl} />}>
      <div className={words.words}>
        <Lobby startUrl={startUrl} />
        <Gym />
        <SchoolYear />
        <ExecBoard />
      </div>
    </SiteShell>
  );
}
