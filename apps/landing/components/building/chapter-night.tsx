import { landingAuthUrls } from "../../lib/auth-urls";
import { PRICE_LINE } from "../../lib/site";
import { ShareButton } from "../site/share-button";
import { StartLink } from "../site/start-link";
import { Night } from "./night";
import { Sign } from "./sign";

/** How a feature's page ends: what it costs, the building at night, and your chapter's sign. */
export function ChapterNight({
  title,
  path,
  building,
}: {
  title: string;
  /** The page itself, which is what the share button sends. */
  path: string;
  building?: React.ReactNode;
}) {
  return (
    <Night
      title={title}
      say={`${PRICE_LINE}.`}
      building={building}
      sign={
        <Sign>
          <span>Your chapter</span>
        </Sign>
      }
    >
      <StartLink href={landingAuthUrls().startUrl} surface="cta-band" />
      <ShareButton surface="cta-band" path={path} />
    </Night>
  );
}
