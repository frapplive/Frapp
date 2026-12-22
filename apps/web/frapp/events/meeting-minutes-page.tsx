"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { minutesOpening, minutesOpeningWebHref } from "@repo/hooks";
import {
  eventPageTabAddressValue,
  eventPageTabFromAddress,
  type EventPageTab,
} from "@repo/hooks/event-page-tabs";
import {
  useMeetingMinutes,
  type MinutesTaskRow,
} from "@repo/hooks/event-minutes";
import { minutesEditorHead } from "@repo/hooks/minutes-editor";
import { MINUTES_PAGE_COPY, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { pushAddress, replaceAddress } from "@/lib/address/address";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { useOpenedFrom } from "../shell/place-address";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { LinkMeeting } from "../minutes/link-meeting";
import { MinutesReadersChip } from "../minutes/minutes-readers";
import { ActionItemTaskPane } from "../tasks/task-form";
import type { MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { Tabs } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { minutesTabPanels } from "./minutes-tabs";
import {
  SuggestedTaskCard,
  SuggestionFormPane,
  type SuggestionOpening,
} from "./suggested-task-card";

const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;
const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

/**
 * Posted minutes with no event, on their own page (#7809): at
 * `/events?meeting=<id>` in Calendar's place, where `minutesOpening` sends
 * them. It draws what an event's page draws for its minutes, with nothing
 * of an event: the minutes' name and day as its head, Link a meeting for an
 * officer who can edit them (#8302), who posted them,
 * the suggested-task card, and the Summary, Notes and Tasks tabs. People
 * is left out: with no event there is no attendance to show. A Notes row
 * opens its part on its own page (`&part=`), as an event's does.
 *
 * Minutes that turn out to have an event, or to be a draft, go on to where
 * `minutesOpening` says; minutes that are gone say so. The phone's
 * `apps/mobile/frapp/events/meeting-minutes.tsx` mirrors it.
 */
export function MeetingMinutesPage({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const minutes = useMeetingMinutes(meetingId);
  const calendar = shellPage(PLACE_PATHS.calendar);
  const from = useOpenedFrom();
  const minutesMenu = useMinutesMenu({ view: "event" });
  const [changing, setChanging] = useState<SuggestionOpening | null>(null);
  const [making, setMaking] = useState<MinutesTaskRow | null>(null);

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
  const title = posted ? posted.title : calendar.title;
  if (changing) {
    return (
      <SuggestionFormPane
        opening={changing}
        back={{ to: title, onBack: () => setChanging(null) }}
        onClose={() => setChanging(null)}
      />
    );
  }
  if (making && posted) {
    return (
      <ActionItemTaskPane
        meetingId={posted.meeting.id}
        row={making}
        back={{ to: title, onBack: () => setMaking(null) }}
        onClose={() => setMaking(null)}
        onCreated={() => setMaking(null)}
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
          // Where it was opened from (Resources' Minutes, a chat), or
          // Calendar, where minutes live, when a link opened it (#8644).
          to: from?.title ?? MINUTES_PAGE_COPY.back,
          onBack: from?.goBack ?? (() => router.push(PLACE_PATHS.calendar)),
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
            tab={params.get(TAB_PARAM)}
            onChangeSuggestion={setChanging}
            onMakeTask={setMaking}
          />
        ) : minutes.status === "none" ? (
          <EmptyLine>{MINUTES_PAGE_COPY.gone}</EmptyLine>
        ) : minutes.status === "error" ? (
          <ErrorCard
            title={MINUTES_PAGE_COPY.cantLoad}
            error={minutes.error}
            retrying={minutes.retrying}
            onRetry={minutes.retry}
          />
        ) : (
          <Skeleton label={MINUTES_PAGE_COPY.loading}>
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonRow />
            <SkeletonRow />
          </Skeleton>
        )}
      </PaneBody>
      {minutesMenu.dialogs}
    </Pane>
  );
}

function PostedBody({
  minutes,
  tab,
  onChangeSuggestion,
  onMakeTask,
  onUnlinked,
}: {
  minutes: Extract<ReturnType<typeof useMeetingMinutes>, { status: "posted" }>;
  /** The address's `tab`. */
  tab: string | null;
  onChangeSuggestion: (opening: SuggestionOpening) => void;
  onMakeTask: (row: MinutesTaskRow) => void;
  onUnlinked: () => void;
}) {
  const { meeting } = minutes;
  const head = minutesEditorHead(meeting);
  const panels = minutesTabPanels({
    minutes,
    people: null,
    onOpenPart: (part) => pushAddress({ [PART_PARAM]: part }),
    onMakeTask,
  });
  const tabs: readonly EventPageTab[] = panels.tabs;
  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-1">
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{head.type}</p>
        <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
          {meeting.event_name}
        </p>
        {head.when ? (
          <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
            {head.when}
          </p>
        ) : null}
        {meeting.can_edit ? (
          <LinkMeeting meeting={meeting} onUndone={onUnlinked} />
        ) : null}
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
          <p className="fr:m-0 fr:text-label fr:text-text-muted">
            {minutes.postedLine}
          </p>
          <MinutesReadersChip meeting={minutes.meeting} />
        </div>
      </div>
      <SuggestedTaskCard
        meeting={minutes.meeting}
        onOpen={onChangeSuggestion}
      />
      {panels.entries.length === 1 ? (
        <div>{panels.entries[0]?.content}</div>
      ) : (
        <Tabs<EventPageTab>
          track="meeting-minutes-page: tabs label"
          label={MINUTES_PAGE_COPY.tabsLabel(minutes.meeting.event_name)}
          value={eventPageTabFromAddress(tab, tabs)}
          onChange={(next) =>
            replaceAddress({
              [TAB_PARAM]: eventPageTabAddressValue(next, tabs),
            })
          }
          tabs={panels.entries}
        />
      )}
    </>
  );
}
