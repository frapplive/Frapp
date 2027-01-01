"use client";

import {
  useMeetingMinutes,
  type PostedMinutes,
} from "@repo/hooks/event-minutes";
import { MINUTES_PAGE_COPY, type MinutesPart } from "@repo/validation";
import { LinkMeeting } from "../minutes/link-meeting";
import { MinutesBars } from "../minutes/minutes-bars";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesRead, MinutesRows } from "../minutes/minutes-read";
import { MinutesFoot } from "../minutes/minutes-readers";
import { MinutesTicket } from "../minutes/minutes-ticket";
import { useAddress } from "../shell/use-address";
import type { MenuEntry } from "@repo/ui/web/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  SuggestedTaskCard,
  SuggestionFormPane,
  useSuggestionForm,
  type SuggestionOpening,
} from "./suggested-task-card";
import { useOpenPart } from "./open-part";

/**
 * Posted minutes with no event, on their own page (#7809), at
 * `/meetings/<id>` (`meeting-record.tsx`). What an event's page draws for its
 * minutes, under a ticket with a calendar on its stub, and Link a meeting on
 * it for an officer who can edit them (#8302). There is no People: with no
 * event nobody was marked. A row opens its part (`useOpenPart`), as an
 * event's does. Minutes still being read wait here, and minutes that are gone
 * say so. The phone's `apps/mobile/frapp/events/meeting-minutes.tsx` mirrors
 * it.
 */
export function MeetingMinutesPage({ meetingId }: { meetingId: string }) {
  const minutes = useMeetingMinutes(meetingId);
  const { finish } = useAddress();
  // This page is only its minutes, so it goes when they do.
  const minutesMenu = useMinutesMenu({
    view: "event",
    onDeleted: () => finish(),
  });
  const openPart = useOpenPart();
  const { opening, place, open, close } = useSuggestionForm();

  const posted = minutes.status === "posted" ? minutes : null;
  const title = posted ? posted.meeting.event_name : MINUTES_PAGE_COPY.title;
  const parts = posted
    ? minutesMenu.entriesFor(posted.meeting, {})
    : { rows: [], last: [] };
  const more: MenuEntry[] | undefined = posted
    ? [
        ...parts.rows,
        // Delete minutes sits under a line, as on an event's ⋯ (#7897).
        ...(parts.last.length > 0 ? ["separator" as const, ...parts.last] : []),
      ]
    : undefined;
  return (
    <>
      <Pane hidden={opening !== null && place === "over"} aria-label={title}>
        <PaneHeader title={title} titleHidden more={more} />
        <PaneBody>
          {posted ? (
            <PostedBody
              minutes={posted}
              onOpenPart={(part) => openPart(posted.meeting.id, part)}
              onChangeSuggestion={open}
            />
          ) : minutes.status === "none" ? (
            <EmptyLine line={MINUTES_PAGE_COPY.gone} />
          ) : minutes.status === "error" ? (
            <ErrorCard
              title={MINUTES_PAGE_COPY.cantLoad}
              error={minutes.error}
              retrying={minutes.retrying}
              onRetry={minutes.retry}
            />
          ) : (
            <MinutesBars ticket />
          )}
        </PaneBody>
        {minutesMenu.dialogs}
      </Pane>
      {opening ? (
        <SuggestionFormPane
          opening={opening}
          place={place}
          back={{ to: title, onBack: close }}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function PostedBody({
  minutes,
  onChangeSuggestion,
  onOpenPart,
}: {
  minutes: PostedMinutes;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
  onOpenPart: (part: MinutesPart) => void;
}) {
  const { meeting, parts, writtenBy } = minutes;
  return (
    <>
      <MinutesTicket meeting={meeting}>
        {meeting.can_edit ? <LinkMeeting meeting={meeting} /> : null}
      </MinutesTicket>
      <SuggestedTaskCard meeting={meeting} onOpen={onChangeSuggestion} />
      <MinutesRead minutes={minutes} />
      <MinutesRows rows={parts} onOpen={onOpenPart} />
      <MinutesFoot meeting={meeting} writtenBy={writtenBy} />
    </>
  );
}
