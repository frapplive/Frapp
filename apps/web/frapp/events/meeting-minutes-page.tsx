"use client";

import { useEffect, useState } from "react";
import { minutesOpening, minutesOpeningWebHref } from "@repo/hooks";
import {
  useMeetingMinutes,
  type PostedMinutes,
} from "@repo/hooks/event-minutes";
import { MINUTES_PAGE_COPY, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { pushAddress } from "@/lib/address/address";
import { LinkMeeting } from "../minutes/link-meeting";
import { MinutesBars } from "../minutes/minutes-bars";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesRead, MinutesRows } from "../minutes/minutes-read";
import { MinutesFoot } from "../minutes/minutes-readers";
import { MinutesTicket } from "../minutes/minutes-ticket";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useOpenedFrom } from "../shell/place-address";
import type { MenuEntry } from "@repo/ui/web/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  SuggestedTaskCard,
  SuggestionFormPane,
  type SuggestionOpening,
} from "./suggested-task-card";
import { useRouter } from "@repo/ui/web/page-move";

const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

/**
 * Posted minutes with no event, on their own page (#7809): at
 * `/events?meeting=<id>` in Calendar's place, where `minutesOpening` sends
 * them. What an event's page draws for its minutes, under a ticket with a
 * calendar on its stub, and Link a meeting on it for an officer who can edit
 * them (#8302). There is no People: with no event nobody was marked. A row
 * opens its part on its own page (`&part=`), as an event's does.
 *
 * Minutes that turn out to have an event, or to be a draft, go on to where
 * `minutesOpening` says; minutes that are gone say so. The phone's
 * `apps/mobile/frapp/events/meeting-minutes.tsx` mirrors it.
 */
export function MeetingMinutesPage({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const minutes = useMeetingMinutes(meetingId);
  const calendar = shellPage(PLACE_PATHS.calendar);
  const from = useOpenedFrom();
  // Where it was opened from (Resources' Minutes, a chat), or Calendar,
  // where minutes live, when a link opened it (#8644).
  const goBack = from?.goBack ?? (() => router.push(PLACE_PATHS.calendar));
  // This page is only its minutes, so it goes when they do.
  const minutesMenu = useMinutesMenu({ view: "event", onDeleted: goBack });
  const [changing, setChanging] = useState<SuggestionOpening | null>(null);

  // Minutes with somewhere else to open replace this page there, so Back
  // skips it.
  const elsewhere = minutes.status === "elsewhere" ? minutes.meeting : null;
  useEffect(() => {
    if (!elsewhere) return;
    router.replace(
      minutesOpeningWebHref(minutesOpening(elsewhere.id, elsewhere)),
    );
  }, [router, elsewhere]);

  const posted = minutes.status === "posted" ? minutes : null;
  const title = posted ? posted.meeting.event_name : calendar.title;
  if (changing) {
    return (
      <SuggestionFormPane
        opening={changing}
        back={{ to: title, onBack: () => setChanging(null) }}
        onClose={() => setChanging(null)}
      />
    );
  }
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
    <Pane>
      <PaneHeader
        title={title}
        back={{
          to: from?.title ?? MINUTES_PAGE_COPY.back,
          onBack: goBack,
        }}
        more={more}
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        {posted ? (
          <PostedBody
            minutes={posted}
            // Linking moved this page on to the event's; Undo comes back.
            onUnlinked={() =>
              router.push(
                minutesOpeningWebHref(
                  minutesOpening(posted.meeting.id, {
                    ...posted.meeting,
                    event_id: null,
                  }),
                ),
              )
            }
            onChangeSuggestion={setChanging}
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
  );
}

function PostedBody({
  minutes,
  onChangeSuggestion,
  onUnlinked,
}: {
  minutes: PostedMinutes;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
  onUnlinked: () => void;
}) {
  const { meeting, parts, writtenBy } = minutes;
  return (
    <>
      <MinutesTicket meeting={meeting}>
        {meeting.can_edit ? (
          <LinkMeeting meeting={meeting} onUndone={onUnlinked} />
        ) : null}
      </MinutesTicket>
      <SuggestedTaskCard meeting={meeting} onOpen={onChangeSuggestion} />
      <MinutesRead minutes={minutes} />
      <MinutesRows
        rows={parts}
        onOpen={(part) => pushAddress({ [PART_PARAM]: part })}
      />
      <MinutesFoot meeting={meeting} writtenBy={writtenBy} />
    </>
  );
}
