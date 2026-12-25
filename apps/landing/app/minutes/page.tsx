import type { Metadata } from "next";
import { ChapterNight } from "../../components/building/chapter-night";
import words from "../../components/building/words.module.css";
import { AgendaRoom } from "../../components/meetings/agenda-room";
import { AttendanceRoom } from "../../components/meetings/attendance-room";
import { DraftRoom } from "../../components/meetings/draft-room";
import { Hall } from "../../components/meetings/hall";
import { LeavingRoom } from "../../components/meetings/leaving-room";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Chapter meeting minutes · Frapp",
  description:
    "Record your fraternity or sorority's chapter meeting and Frapp writes the minutes. You check the draft and post it, and people leave with their own tasks.",
  path: ROUTES.meetings,
});

/**
 * The Meetings page (`spec/ui/landing/README.md` § Chat, Events and Meetings):
 * one meeting, from the table everybody's at to the door they leave by.
 * Everybody drawn in it is made up.
 */
export default function MeetingsPage() {
  const { startUrl } = landingAuthUrls();
  return (
    <SiteShell
      boards={false}
      ending={
        <ChapterNight
          title="Try it at your next meeting"
          path={ROUTES.meetings}
        />
      }
    >
      <div className={words.words}>
        <Hall startUrl={startUrl} />
        <AgendaRoom />
        <AttendanceRoom />
        <DraftRoom />
        <LeavingRoom />
      </div>
    </SiteShell>
  );
}
