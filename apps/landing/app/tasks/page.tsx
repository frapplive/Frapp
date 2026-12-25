import type { Metadata } from "next";
import { ChapterNight } from "../../components/building/chapter-night";
import words from "../../components/building/words.module.css";
import { SiteShell } from "../../components/site/site-shell";
import { CopyRoom } from "../../components/tasks/copy-room";
import { FrontLawn } from "../../components/tasks/front-lawn";
import { Kitchen } from "../../components/tasks/kitchen";
import { MoreTime } from "../../components/tasks/more-time";
import { RakedLawn } from "../../components/tasks/raked-lawn";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Chapter tasks · Frapp",
  description:
    "Tasks for fraternity and sorority chapters. Give them out, see who's done, and nudge anyone who's late.",
  path: ROUTES.tasks,
});

/**
 * The Tasks page (`spec/ui/landing/README.md` § Tasks, Documents and Ask):
 * the jobs around a chapter's house, from the front lawn to the calendar on
 * the wall. Everybody in it is made up.
 */
export default function TasksPage() {
  return (
    <SiteShell
      boards={false}
      ending={
        <ChapterNight title="Give out your first task" path={ROUTES.tasks} />
      }
    >
      <div className={words.words}>
        <FrontLawn startUrl={landingAuthUrls().startUrl} />
        <CopyRoom />
        <Kitchen />
        <RakedLawn />
        <MoreTime />
      </div>
    </SiteShell>
  );
}
