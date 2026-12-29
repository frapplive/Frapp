"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import {
  councilEventIsGone,
  useCouncilEvent,
  useCouncilCalendarAccess,
} from "@repo/hooks/use-council-events";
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
import { useShellAccess } from "../shell/use-shell-access";
import { useWindowForm } from "../shell/use-window-form";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { CouncilCalendarPane } from "./calendar-pane";
import { CouncilEventFormPane } from "./event-form-pane";
import {
  CouncilEventChapterPane,
  CouncilEventPane,
  CouncilEventSkeleton,
} from "./event-page";
import { useRouter } from "@repo/ui/web/page-move";

const PARAMS = WEB_ADDRESS_PARAMS.councilEvents;

/**
 * A council's Calendar (#8909, #9148): the wall and its days
 * (`calendar-pane.tsx`). An event opens in the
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
  const [making, setMaking] = useState<{ day?: string } | null>(null);
  const stop = () => setMaking(null);
  useOpenWhenAsked(
    manage && params.get(ONE_SHOT_ADDRESS_PARAMS.new) !== null,
    () => setMaking({}),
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
        day={making.day}
        back={single ? { to: page.title, onBack: stop } : undefined}
        onClose={stop}
        onSaved={stop}
      />
    ) : null;
  if (single && form) return form;
  return (
    <>
      <CouncilCalendarPane
        known={access.permissions !== undefined}
        allowed={allowed}
        onNew={manage ? (day) => setMaking({ day }) : undefined}
        making={making !== null}
        onClose={onClose}
      />
      {form}
    </>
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
            <CouncilEventSkeleton />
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
