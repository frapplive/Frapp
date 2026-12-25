import type { Metadata } from "next";
import { Bonfire } from "../../components/ask/bonfire";
import { BowlingAlley } from "../../components/ask/bowling-alley";
import { Gallery } from "../../components/ask/gallery";
import { Switchboard } from "../../components/ask/switchboard";
import { Vault } from "../../components/ask/vault";
import { ChapterNight } from "../../components/building/chapter-night";
import words from "../../components/building/words.module.css";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Ask your chapter anything · Frapp",
  description:
    "Ask your fraternity or sorority chapter anything. Frapp Intelligence answers from your files, minutes and calendar, and you can see where the answer came from.",
  path: ROUTES.ask,
});

/**
 * The Ask page (`spec/ui/landing/README.md` § Tasks, Documents and Ask): what
 * Frapp Intelligence answers, and where it looks. Everybody in it is made up.
 */
export default function AskPage() {
  return (
    <SiteShell
      boards={false}
      ending={
        <ChapterNight title="Ask your first question" path={ROUTES.ask} />
      }
    >
      <div className={words.words}>
        <Switchboard startUrl={landingAuthUrls().startUrl} />
        <Gallery />
        <Bonfire />
        <BowlingAlley />
        <Vault />
      </div>
    </SiteShell>
  );
}
