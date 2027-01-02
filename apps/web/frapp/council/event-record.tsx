"use client";

import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import {
  councilEventIsGone,
  useCouncilCalendarAccess,
  useCouncilEvent,
} from "@repo/hooks/use-council-events";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  usePathname,
  useRouter,
  useSearchParams,
} from "@repo/ui/web/page-move";
import {
  councilEventWebHref,
  hasCouncilCalendar,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { validDayParam } from "../calendar/calendar-address";
import { recordAt } from "../shell/opens-as";
import { OpeningForm, useLeaveUnopened } from "../shell/opening-form";
import { useAddress } from "../shell/use-address";
import { useShellAccess } from "../shell/use-shell-access";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { CouncilEventFormPane } from "./event-form-pane";
import {
  CouncilEventChapterPane,
  CouncilEventPane,
  CouncilEventSkeleton,
} from "./event-page";

const PARAMS = WEB_ADDRESS_PARAMS.councilEvents;

/**
 * What a council's Calendar opens over a page (`shell/opens-as.ts`): an event,
 * with one chapter at it a level of its own (`&chapter=`), the event's Edit,
 * and New event.
 */
export function CouncilEventRecord() {
  const params = useSearchParams();
  const record = recordAt(`${usePathname()}?${params}`);
  const id = record?.id ?? "";
  switch (record?.kind) {
    case "council-event":
      // Another event starts its page afresh: no dialog carries over.
      return <EventPage key={id} eventId={id} />;
    case "edit-council-event":
      return <EditEvent key={id} eventId={id} />;
    case "new-council-event":
      return <NewEvent />;
    default:
      return null;
  }
}

/** Whether the member may make and change events; anyone else's form leaves. */
function useManages(): boolean {
  const { access } = useShellAccess();
  const { manage } = useCouncilCalendarAccess(access);
  const known = access.permissions !== undefined && access.kind !== undefined;
  useLeaveUnopened(known && !manage);
  return manage;
}

/** New event (`?new=1`), on `&day=`'s day. */
function NewEvent() {
  const router = useRouter();
  const day = validDayParam(useSearchParams().get(PARAMS.day));
  return useManages() ? (
    <CouncilEventFormPane
      editing={null}
      day={day}
      onSaved={({ id }) => router.replace(councilEventWebHref(id))}
    />
  ) : (
    <OpeningForm heading={WORDS.newTitle} />
  );
}

function EditEvent({ eventId }: { eventId: string }) {
  const { finish } = useAddress();
  const manages = useManages();
  const { data: event, error, isError } = useCouncilEvent(eventId);
  useLeaveUnopened(
    event || !isError
      ? null
      : councilEventIsGone(error)
        ? WORDS.gone
        : WORDS.eventCantLoad,
  );
  return manages && event ? (
    <CouncilEventFormPane editing={event} onSaved={() => finish()} />
  ) : (
    <OpeningForm heading={WORDS.editTitle} />
  );
}

function EventPage({ eventId }: { eventId: string }) {
  const { access } = useShellAccess();
  const { manage, names } = useCouncilCalendarAccess(access);
  const { push, close, finish } = useAddress();
  const chapterId = useSearchParams().get(PARAMS.chapter);
  const allowed = hasCouncilCalendar(access);
  const read = useCouncilEvent(eventId);
  const event = read.data;

  if (!event) {
    const barred = access.permissions !== undefined && !allowed;
    const missing = barred || read.isError;
    return (
      <Pane>
        {/* Its ticket says the name, so this is hidden until there is none. */}
        <PaneHeader title={EVENT_PAGE_WORDS.title} titleHidden={!missing} />
        <PaneBody>
          {barred ? (
            <EmptyLine line={WORDS.noAccess} />
          ) : councilEventIsGone(read.error) ? (
            <EmptyLine line={WORDS.gone} />
          ) : read.isError ? (
            <ErrorCard
              title={WORDS.eventCantLoad}
              error={read.error}
              retrying={read.isFetching}
              onRetry={() => void read.refetch()}
            />
          ) : (
            <CouncilEventSkeleton />
          )}
        </PaneBody>
      </Pane>
    );
  }

  const chapter = names
    ? event.chapters.find(({ id }) => id === chapterId)
    : undefined;
  return chapter ? (
    <CouncilEventChapterPane
      key={chapter.id}
      event={event}
      chapter={chapter}
      onBack={() => close([PARAMS.chapter])}
    />
  ) : (
    <CouncilEventPane
      event={event}
      manage={manage}
      names={names}
      onOpenChapter={(id) => push({ [PARAMS.chapter]: id })}
      onEdit={() => push({ [PARAMS.edit]: "1" })}
      onDeleted={() => finish()}
    />
  );
}
