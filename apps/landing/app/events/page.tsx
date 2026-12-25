import type { Metadata } from "next";
import { ChapterNight } from "../../components/building/chapter-night";
import words from "../../components/building/words.module.css";
import { Bedroom } from "../../components/events/bedroom";
import { Closet } from "../../components/events/closet";
import { EmptyBuilding } from "../../components/events/empty-building";
import { Hero } from "../../components/events/hero";
import { Road } from "../../components/events/road";
import { Theater } from "../../components/events/theater";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Chapter events in one calendar · Frapp",
  description:
    "Frapp puts a fraternity or sorority chapter's events, tasks and birthdays in one calendar. Make an event from a message, invite everyone or just some people, and get a reminder before required events.",
  path: ROUTES.events,
});

/**
 * The Events page (`spec/ui/landing/README.md` § Chat, Events and Meetings), on
 * the same campus as Home. Everybody drawn in it is made up.
 */
export default function EventsPage() {
  const { startUrl } = landingAuthUrls();
  return (
    <SiteShell
      boards={false}
      ending={
        <ChapterNight
          title="Start with your next event"
          path={ROUTES.events}
          building={<EmptyBuilding />}
        />
      }
    >
      <div className={words.words}>
        <Hero startUrl={startUrl} />
        <Theater />
        <Road />
        <Bedroom />
        <Closet />
      </div>
    </SiteShell>
  );
}
