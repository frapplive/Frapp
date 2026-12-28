"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  COUNCIL_EVENT_VIEWS as VIEWS,
  COUNCIL_EVENT_WORDS as WORDS,
  councilEventAsk,
  councilEventMonths,
  councilEventWhen,
  type CouncilEventView,
} from "@repo/hooks/council-events";
import {
  councilEventIsGone,
  useCouncilEvent,
  useCouncilEvents,
  useCouncilCalendarAccess,
} from "@repo/hooks/use-council-events";
import { useKeptView } from "@repo/hooks/kept-view";
import { useNowDate } from "@repo/hooks/use-now";
import { useOpenWhenAsked } from "@repo/hooks/use-open-when-asked";
import {
  hasCouncilCalendar,
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import {
  closeAddress,
  consumeAddressParam,
  pushAddress,
  replaceAddress,
} from "@/lib/address/address";
import { CHAT_PATH, PAGE_PATHS, shellPage } from "../shell/pages";
import { useRecordBack } from "../shell/place-address";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useWindowForm } from "../shell/use-window-form";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ViewSwitch } from "@repo/ui/web/segments";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { CouncilEventFormPane } from "./event-form-pane";
import { CouncilEventChapterPane, CouncilEventPane } from "./event-page";

const PARAMS = WEB_ADDRESS_PARAMS.councilEvents;

/**
 * A council's Calendar (#8909; boards ce-1 to ce-6): its events by month,
 * what is coming first, with the past one press away. An event opens in the
 * calendar's place (`?event=`), one chapter at it beside that
 * (`&chapter=`), and New event and Edit beside whatever they were opened from.
 *
 * `members:view` reads it; `council:calendar_manage` makes, changes and
 * opens check-in.
 */
export function CouncilEventsPage() {
  const router = useRouter();
  const params = useSearchParams();
  const page = shellPage(PAGE_PATHS.councilCalendar);
  const { access } = useShellAccess();
  const allowed = hasCouncilCalendar(access);
  const { manage, names } = useCouncilCalendarAccess(access);
  const single = useWindowForm() !== "wide";
  const onClose = page.closes ? () => router.push(CHAT_PATH) : undefined;
  const eventId = params.get(PARAMS.event);

  // The sidebar's New opens the form here (`?new=1`), once.
  const [making, setMaking] = useState(false);
  useOpenWhenAsked(
    manage && params.get(ONE_SHOT_ADDRESS_PARAMS.new) !== null,
    () => setMaking(true),
    () => consumeAddressParam(ONE_SHOT_ADDRESS_PARAMS.new),
  );

  if (eventId && allowed) {
    return (
      <EventPlace
        key={eventId}
        eventId={eventId}
        manage={manage}
        names={names}
        single={single}
        onClose={onClose}
      />
    );
  }

  const form =
    making && manage ? (
      <CouncilEventFormPane
        editing={null}
        back={
          single
            ? { to: page.title, onBack: () => setMaking(false) }
            : undefined
        }
        onClose={() => setMaking(false)}
        onSaved={() => setMaking(false)}
      />
    ) : null;
  if (single && form) return form;
  return (
    <>
      <CalendarPane
        known={access.permissions !== undefined}
        allowed={allowed}
        onNew={manage ? () => setMaking(true) : undefined}
        making={making}
        onClose={onClose}
      />
      {form}
    </>
  );
}

function CalendarPane({
  known,
  allowed,
  onNew,
  making,
  onClose,
}: {
  known: boolean;
  allowed: boolean;
  onNew?: () => void;
  making: boolean;
  onClose?: () => void;
}) {
  const page = shellPage(PAGE_PATHS.councilCalendar);
  const now = useNowDate();
  const [view, setView] = useKeptView<CouncilEventView>(
    "council-calendar:view",
    "upcoming",
  );
  const events = useCouncilEvents({ enabled: allowed });
  const months = councilEventMonths(events.data ?? [], view, now);

  let body;
  if (known && !allowed) {
    body = <EmptyLine line={WORDS.noAccess} />;
  } else if (!events.data) {
    body = events.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={events.error}
        retrying={events.isFetching}
        onRetry={() => void events.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  } else if (months.length === 0) {
    body =
      view === "past" ? (
        <EmptyPlace place="archive" />
      ) : (
        <EmptyPlace place="councilEvents" onAdd={onNew} />
      );
  } else {
    body = months.map((month) => (
      <section key={month.key} className="fr:flex fr:flex-col fr:gap-2">
        <SectionHeader title={month.title} />
        <Group>
          {month.events.map((event) => {
            const ask = councilEventAsk(event);
            return (
              <Row
                key={event.id}
                lead={<Symbol name="calendar" />}
                title={event.name}
                meta={councilEventWhen(event.starts_at, now)}
                track="council calendar: event"
                onOpen={() => pushAddress({ [PARAMS.event]: event.id })}
                trailing={
                  ask ? (
                    <span className="fr:text-label fr:whitespace-nowrap fr:text-text-muted">
                      {ask}
                    </span>
                  ) : undefined
                }
              />
            );
          })}
        </Group>
      </section>
    ));
  }

  return (
    <Pane width="fill">
      <PaneHeader
        title={page.title}
        views={
          allowed ? (
            <ViewSwitch
              label={WORDS.views}
              views={VIEWS}
              value={view}
              onChange={setView}
            />
          ) : undefined
        }
        action={
          onNew ? (
            <NewButton
              thing={WORDS.event}
              aria-expanded={making}
              onClick={onNew}
            />
          ) : undefined
        }
        onClose={onClose}
      />
      <PaneBody keep={`council-calendar:${view}`}>
        <ReadOnlyRow />
        {body}
      </PaneBody>
    </Pane>
  );
}

/** An event in the calendar's place, with a chapter or its Edit beside it. */
function EventPlace({
  eventId,
  manage,
  names,
  single,
  onClose,
}: {
  eventId: string;
  manage: boolean;
  names: boolean;
  single: boolean;
  onClose?: () => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const title = shellPage(PAGE_PATHS.councilCalendar).title;
  const read = useCouncilEvent(eventId);
  const event = read.data;
  const editing = manage && params.get(PARAMS.edit) !== null;
  const chapterId = names && !editing ? params.get(PARAMS.chapter) : null;
  const back = useRecordBack({
    to: title,
    onBack: () => closeAddress([PARAMS.event, PARAMS.chapter, PARAMS.edit]),
  });

  if (!event) {
    return (
      <Pane width="fill">
        <PaneHeader title={title} back={back} onClose={onClose} />
        <PaneBody>
          {councilEventIsGone(read.error) ? (
            <EmptyLine line={WORDS.gone} />
          ) : read.isError ? (
            <ErrorCard
              title={WORDS.eventCantLoad}
              error={read.error}
              retrying={read.isFetching}
              onRetry={() => void read.refetch()}
            />
          ) : (
            <Skeleton label={WORDS.eventLoading}>
              <SkeletonRow lead="thing" />
              <SkeletonRow lead="thing" />
            </Skeleton>
          )}
        </PaneBody>
      </Pane>
    );
  }

  const chapter = event.chapters.find((each) => each.id === chapterId);
  const closeEdit = () => closeAddress([PARAMS.edit]);
  const closeChapter = () => closeAddress([PARAMS.chapter]);
  const beside = editing ? (
    <CouncilEventFormPane
      editing={event}
      back={single ? { to: event.name, onBack: closeEdit } : undefined}
      onClose={closeEdit}
      onSaved={closeEdit}
    />
  ) : chapter ? (
    <CouncilEventChapterPane
      key={chapter.id}
      event={event}
      chapter={chapter}
      back={single ? { to: event.name, onBack: closeChapter } : undefined}
      onClose={closeChapter}
    />
  ) : null;
  if (single && beside) return beside;
  return (
    <>
      <CouncilEventPane
        event={event}
        manage={manage}
        names={names}
        openChapterId={chapter?.id ?? null}
        onOpenChapter={(id) =>
          chapter
            ? replaceAddress({ [PARAMS.chapter]: id })
            : pushAddress({ [PARAMS.chapter]: id, [PARAMS.edit]: null })
        }
        onEdit={() =>
          pushAddress({ [PARAMS.edit]: "1", [PARAMS.chapter]: null })
        }
        onDeleted={() => router.replace(PAGE_PATHS.councilCalendar)}
        back={back}
        onClose={onClose}
        narrowed={chapter !== undefined}
      />
      {beside}
    </>
  );
}
