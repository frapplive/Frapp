import type { Metadata } from "next";
import { Ending } from "../../components/building/lawn";
import words from "../../components/building/words.module.css";
import { Hero } from "../../components/chapters/hero";
import { NextDoor } from "../../components/chapters/next-door";
import { NightGame } from "../../components/chapters/night-game";
import { YourRoom } from "../../components/chapters/your-room";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Fraternity and sorority chapters on Frapp",
  description:
    "Bring your fraternity or sorority chapter to Frapp, the chat app that started in ours. See what other chapters suggest, put your chapter's name up, and bring in another chapter.",
  path: ROUTES.chapters,
});

/**
 * The Chapters page (`spec/ui/landing/README.md` § Chapters): the house Frapp
 * started in, everybody's say in it, the room your chapter would get, and the
 * house next door. The houses are the ones people sign in to the app at.
 */
export default function ChaptersPage() {
  const { startUrl, suggestionsUrl, chapterPlanUrl } = landingAuthUrls();
  return (
    <SiteShell boards={false} ending={<Ending ground="#122024" />}>
      <div className={words.words}>
        <Hero startUrl={startUrl} />
        <NightGame suggestionsUrl={suggestionsUrl} />
        <YourRoom startUrl={startUrl} />
        <NextDoor planUrl={chapterPlanUrl} />
      </div>
    </SiteShell>
  );
}
