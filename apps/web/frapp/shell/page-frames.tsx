"use client";

import type { ComponentType, ReactNode } from "react";
import { AskBars } from "../ask/ask-bars";
import { ScheduleBars } from "../calendar/calendar-bars";
import { ConversationFrame } from "../chat/conversation-frame";
import { MessagesFrame } from "../chat/messages-frame";
import { DirectoryPageBars } from "../directory/directory-bars";
import { AlbumsBars } from "../photos/albums-bars";
import { ProfileBars } from "../profile/profile-bars";
import { RecruitmentBars } from "../recruitment/recruitment-bars";
import { ResourcesBars } from "../resources/resources-bars";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Wordmark } from "../ui/wordmark";
import { CHAT_PATH, PAGE_PATHS, PLACE_PATHS, shellPage } from "./pages";

/** A page's header over the bars the page itself draws while it loads. */
function framed(path: string, bars: ReactNode) {
  const { title } = shellPage(path);
  return function PageFrame() {
    return (
      <Pane>
        <PaneHeader title={title} />
        <PaneBody>{bars}</PaneBody>
      </Pane>
    );
  };
}

/** Your Profile is the Directory with your page beside it, or your page alone in a narrow window. */
function ProfileFrame() {
  return (
    <>
      <Pane width="fill" className="fr:max-narrow:hidden">
        <PaneHeader title={shellPage(PLACE_PATHS.directory).title} />
        <PaneBody>
          <DirectoryPageBars />
        </PaneBody>
      </Pane>
      <Pane width="side" className="fr:max-narrow:w-auto fr:max-narrow:flex-1">
        <PaneHeader title={shellPage(PAGE_PATHS.profile).title} compact />
        <PaneBody>
          <ProfileBars />
        </PaneBody>
      </Pane>
    </>
  );
}

function AskFrame() {
  return (
    <Pane>
      <PaneHeader
        title={shellPage(PAGE_PATHS.ask).title}
        titleNode={<Wordmark role="display" />}
      />
      <AskBars />
    </Pane>
  );
}

/**
 * Each page before its code or the access check is in, by its address: the
 * same bars the page draws while its reads are out. Drawn by the server too
 * (`AppFrame`), so they import nothing heavy and fold by breakpoint.
 */
export const PAGE_FRAMES: Partial<Record<string, ComponentType>> = {
  // A conversation is messages from the bottom up, never a list of rows.
  [CHAT_PATH]: ConversationFrame,
  [PLACE_PATHS.messages]: MessagesFrame,
  [PLACE_PATHS.calendar]: framed(PLACE_PATHS.calendar, <ScheduleBars />),
  [PLACE_PATHS.resources]: framed(PLACE_PATHS.resources, <ResourcesBars />),
  [PLACE_PATHS.directory]: framed(PLACE_PATHS.directory, <DirectoryPageBars />),
  [PLACE_PATHS.recruitment]: framed(
    PLACE_PATHS.recruitment,
    <RecruitmentBars />,
  ),
  [PLACE_PATHS.photos]: framed(PLACE_PATHS.photos, <AlbumsBars />),
  [PAGE_PATHS.profile]: ProfileFrame,
  [PAGE_PATHS.ask]: AskFrame,
};
