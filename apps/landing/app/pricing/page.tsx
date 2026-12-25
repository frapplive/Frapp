import type { Metadata } from "next";
import { ChapterSign } from "../../components/building/chapter-sign";
import { Night } from "../../components/building/night";
import words from "../../components/building/words.module.css";
import { ExecBoard } from "../../components/pricing/exec-board";
import { Gym } from "../../components/pricing/gym";
import { Lobby } from "../../components/pricing/lobby";
import { SchoolYear } from "../../components/pricing/school-year";
import { ShareButton } from "../../components/site/share-button";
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
    <SiteShell
      boards={false}
      ending={
        <Night
          title="Set up your chapter"
          say={
            <>
              You can do it tonight by yourself, and invite your exec board when
              you like how it&nbsp;looks.
            </>
          }
          sign={<ChapterSign startUrl={startUrl} />}
        >
          <ShareButton surface="cta-band" path={ROUTES.pricing} />
        </Night>
      }
    >
      <div className={words.words}>
        <Lobby startUrl={startUrl} />
        <Gym />
        <SchoolYear />
        <ExecBoard />
      </div>
    </SiteShell>
  );
}
