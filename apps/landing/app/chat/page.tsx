import type { Metadata } from "next";
import { ChapterNight } from "../../components/building/chapter-night";
import words from "../../components/building/words.module.css";
import { FrontSteps } from "../../components/chat/front-steps";
import { HouseRoom } from "../../components/chat/house-room";
import { Kitchen } from "../../components/chat/kitchen";
import { MailSlot } from "../../components/chat/mail-slot";
import { MailboxRoom } from "../../components/chat/mailboxes";
import { SiteShell } from "../../components/site/site-shell";
import { landingAuthUrls } from "../../lib/auth-urls";
import { routeMetadata } from "../../lib/route-metadata";
import { ROUTES } from "../../lib/site";

export const metadata: Metadata = routeMetadata({
  title: "Chapter chat for fraternities and sororities · Frapp",
  description:
    "Chapter chat for fraternities and sororities. Channels for the plans, and DMs for everything else.",
  path: ROUTES.chat,
});

/**
 * The Chat page (`spec/ui/landing/README.md` § Chat, Events and Meetings): a
 * chapter's house, from the front steps to the mailboxes by the stairs.
 * Everybody in it is made up.
 */
export default function ChatPage() {
  return (
    <SiteShell
      boards={false}
      ending={
        <ChapterNight title="Start with your exec board" path={ROUTES.chat} />
      }
    >
      <div className={words.words}>
        <FrontSteps startUrl={landingAuthUrls().startUrl} />
        <MailSlot />
        <Kitchen />
        <HouseRoom />
        <MailboxRoom />
      </div>
    </SiteShell>
  );
}
