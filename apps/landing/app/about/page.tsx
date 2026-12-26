import type { Metadata } from "next";
import { Diner } from "../../components/about/diner";
import { Hero } from "../../components/about/hero";
import { Lake } from "../../components/about/lake";
import { Porch } from "../../components/about/porch";
import { ToDoLists } from "../../components/about/to-do-lists";
import { Ending } from "../../components/building/lawn";
import words from "../../components/building/words.module.css";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "About · Frapp",
  description:
    "Frapp, the chapter app for fraternities and sororities, is made by people who run a chapter. It started inside our own chapter, and our chapter still gets every update first.",
  path: ROUTES.about,
});

/**
 * The About page (`spec/ui/landing/README.md`): the town Frapp started in, and
 * what we do with it, from the wall over the river to our front door.
 */
export default function AboutPage() {
  return (
    <SiteShell boards={false} ending={<Ending ground="#1a1830" />}>
      <div className={words.words}>
        <Hero startUrl={landingAuthUrls().startUrl} />
        <ToDoLists />
        <Lake />
        <Diner />
        <Porch />
      </div>
    </SiteShell>
  );
}
