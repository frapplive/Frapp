import type { Metadata } from "next";
import { Night } from "../../components/building/night";
import { Sign } from "../../components/building/sign";
import words from "../../components/building/words.module.css";
import { Fair } from "../../components/councils/fair";
import { FormRoom } from "../../components/councils/form-room";
import { ListRoom } from "../../components/councils/list-room";
import { NotesRooms } from "../../components/councils/notes-rooms";
import { SchoolRoom } from "../../components/councils/school-room";
import { ShareButton } from "../../components/site/share-button";
import { SiteShell } from "../../components/site/site-shell";
import { StartLink } from "../../components/site/start-link";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { COUNCIL_PRICE_LINE, ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Frapp for councils: one recruitment sign-up list",
  description:
    "Frapp gives fraternity and sorority councils one sign-up list for recruitment. Students sign up once, and each chapter gets the ones who picked it.",
  path: ROUTES.councils,
});

/**
 * The Councils page (`spec/ui/landing/README.md` § Councils), on the same
 * campus as Home and Pricing. What it costs comes at the end. Everybody and
 * every chapter drawn in it is made up.
 */
export default function CouncilsPage() {
  const { startCouncilUrl } = landingAuthUrls();
  return (
    <SiteShell
      boards={false}
      starts="council"
      ending={
        <Night
          title="Start your council"
          say={COUNCIL_PRICE_LINE}
          sign={
            <Sign>
              <span>Your council</span>
            </Sign>
          }
        >
          <StartLink
            starts="council"
            href={startCouncilUrl}
            surface="cta-band"
          />
          <ShareButton surface="cta-band" to="council" path={ROUTES.councils} />
        </Night>
      }
    >
      <div className={words.words}>
        <Fair startUrl={startCouncilUrl} />
        <FormRoom />
        <ListRoom />
        <NotesRooms />
        <SchoolRoom />
      </div>
    </SiteShell>
  );
}
