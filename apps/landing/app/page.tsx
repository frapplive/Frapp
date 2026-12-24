import type { Metadata } from "next";
import { AccessRoom } from "../components/home/access-room";
import { AnswersRoom } from "../components/home/answers-room";
import { ChannelsRoom } from "../components/home/channels-room";
import { Ending } from "../components/home/ending";
import { Hero } from "../components/home/hero";
import words from "../components/building/words.module.css";
import { MeetingRoom } from "../components/home/meeting-room";
import { SuggestionsRoom } from "../components/home/suggestions-room";
import { TaskPipes } from "../components/home/task-pipes";
import { TasksRoom } from "../components/home/tasks-room";
import { WhereYouAre } from "../components/home/where-you-are";
import { SiteShell } from "../components/site/site-shell";
import { landingAuthUrls } from "../lib/auth-urls";
import { HOME_DESCRIPTION, SITE_URL } from "../lib/site";

/**
 * The home `<head>` is the root layout's; the page adds only its canonical,
 * which a layout cannot set without every page below it inheriting `/`.
 */
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

/**
 * What a search engine reads about the product, the company and the site, as
 * one graph. No offers: nothing can be paid for yet, so there is no price a
 * search result could state without the free period beside it.
 */
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "Frapp",
      applicationCategory: "CommunicationApplication",
      operatingSystem: "iOS, macOS, Windows, Web",
      url: `${SITE_URL}/`,
      description: HOME_DESCRIPTION,
      brand: { "@type": "Brand", name: "Frapp" },
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "Frapp",
      url: `${SITE_URL}/`,
      logo: `${SITE_URL}/icon.png`,
      email: "team@frapp.live",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      name: "Frapp",
      url: `${SITE_URL}/`,
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ],
};

/**
 * The home page (#8871, `spec/ui/landing/README.md` § Home): a walk through a
 * campus building, following one vote from the meeting it was taken in to the
 * answer somebody gets months later. Everything drawn is made-up demo data;
 * no name here is a real member.
 */
export default function Home() {
  const { startUrl, suggestionsUrl } = landingAuthUrls();
  return (
    <SiteShell
      boards={false}
      mark={<WhereYouAre />}
      ending={<Ending startUrl={startUrl} />}
    >
      <div className={words.words}>
        <Hero startUrl={startUrl} />
        <ChannelsRoom />
        <TaskPipes>
          <MeetingRoom />
          <TasksRoom />
        </TaskPipes>
        <AnswersRoom />
        <AccessRoom />
        <SuggestionsRoom suggestionsUrl={suggestionsUrl} />
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
      />
    </SiteShell>
  );
}
