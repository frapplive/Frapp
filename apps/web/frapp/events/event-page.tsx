"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import {
  useEventMinutes,
  useMinutesPeople,
  type EventMinutes as EventMinutesData,
  type MinutesPeople,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventPage as EventPageData,
} from "@repo/hooks/event-page";
import {
  EVENT_PAGE_COPY,
  eventWebHref,
  MINUTES_PAGE_COPY,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { pushAddress, replaceAddress } from "@/lib/address/address";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { Chip, EventDot, eventColorOf } from "../ui/chip";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { EventAgenda } from "./event-agenda";
import { AskExcuseDialog, EventExcuses, MyExcuse } from "./event-excuses";
import { EventMinutes } from "./event-minutes";
import { openMinutesEditor } from "./minutes-not-yet";
import { EventPeople } from "./event-people";

/** The one-shot mark a link uses to open Ask to be excused (`?excuse=1`). */
const EXCUSE_PARAM = WEB_ADDRESS_PARAMS.events.excuse;
/** Take / Edit attendance over the event (`?attend=1`, 3A7, #7006). */
const ATTEND_PARAM = WEB_ADDRESS_PARAMS.events.attend;

/**
 * Today's editor (`?event=<id>&edit=1`), which stays on today's page until
 * 3A9. A full load: it is the other app's page.
 */
function openEditor(eventId: string) {
  window.location.assign(
    `${eventWebHref(eventId)}&${WEB_ADDRESS_PARAMS.events.edit}=1`,
  );
}

type Ready = Extract<EventPageData, { status: "ready" }>;

/**
 * An event's page in the new look (cutover 3A6, #7005; R3Event,
 * R3EventPast, R15Calendar's "Ask to be excused"), at `/events?event=<id>`
 * with the preview on. Everything about the event is here: its head, the
 * live card while it is on, the excuses to decide or the member's own, and
 * its people. What it says, and for whom, is `useEventPage`
 * (`@repo/hooks/event-page`), which the phone's screen reads too.
 *
 * Take attendance (3A7, #7006) is the live card's one white button, and
 * Edit attendance the past card's, for whoever takes it; both open
 * `?attend=1` over this page (`take-attendance.tsx`). Posted minutes add
 * their tabs under the head (`event-minutes.tsx`, #7280), whose People tab
 * then holds who came and Edit attendance in place of the past card and
 * the page's own People (3B3, #7286), then the agenda
 * (`event-agenda.tsx`, #7283), and "Edit minutes" to the ⋯ for whoever may
 * edit them (R15: the event's Edit stays the event's), which opens the
 * one-page editor (`/events?minutes=<id>`, 3B6, #7288). Edit opens today's
 * editor (`?edit=1` stays on today's page) until 3A9 builds the new form.
 */
export function EventPage({ eventId }: { eventId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const page = useEventPage(eventId);
  const minutes = useEventMinutes(eventId);
  const minutesPeople = useMinutesPeople(
    page,
    minutes.status === "posted" ? minutes.meeting : null,
  );
  const hold = usePaidWriteHold();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const [asking, setAsking] = useState(false);

  // `?excuse=1` (a notification's or a chat card's Can't make it) opens the
  // ask once it can be asked, then leaves the address.
  const wantsAsk = params.get(EXCUSE_PARAM) !== null;
  const offer = page.status === "ready" && page.myExcuse.kind === "offer";
  const settled =
    page.status === "gone" ||
    page.status === "error" ||
    (page.status === "ready" && page.myExcuse.kind !== "none");
  // Opened while rendering (the address is the input), so the dialog is up
  // in the same pass; the effect only takes the mark off the address.
  if (wantsAsk && offer && !asking) setAsking(true);
  useEffect(() => {
    if (wantsAsk && (offer || settled)) {
      replaceAddress({ [EXCUSE_PARAM]: null });
    }
  }, [wantsAsk, offer, settled]);

  const title = page.status === "ready" ? page.event.name : calendar.title;
  return (
    <Pane>
      <PaneHeader
        title={title}
        back={{
          to: EVENT_PAGE_WORDS.back,
          onBack: () => router.push(PLACE_PATHS.calendar),
        }}
        action={
          page.status === "ready" && page.canEdit ? (
            <Button unmet={hold.hold} onClick={() => openEditor(eventId)}>
              {EVENT_PAGE_WORDS.edit}
            </Button>
          ) : undefined
        }
        more={
          page.status === "ready" &&
          minutes.status === "posted" &&
          minutes.canEdit
            ? [
                {
                  label: MINUTES_PAGE_COPY.editMinutes,
                  icon: <Pencil />,
                  onSelect: () => openMinutesEditor(minutes.meeting.id),
                },
              ]
            : undefined
        }
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <EventPageBody
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={() => setAsking(true)}
          onAttend={() => pushAddress({ [ATTEND_PARAM]: "1" })}
        />
      </PaneBody>
      {page.status === "ready" ? (
        <AskExcuseDialog
          eventId={eventId}
          subtitle={page.askSubtitle}
          editing={page.myExcuse.kind === "sent" ? page.myExcuse.reason : null}
          open={asking}
          onOpenChange={setAsking}
        />
      ) : null}
    </Pane>
  );
}

function EventPageBody({
  page,
  minutes,
  minutesPeople,
  onAsk,
  onAttend,
}: {
  page: EventPageData;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onAttend: () => void;
}) {
  switch (page.status) {
    case "loading":
      return <EventPageSkeleton />;
    case "gone":
      return <EmptyLine>{EVENT_PAGE_WORDS.gone}</EmptyLine>;
    case "error":
      return (
        <ErrorCard
          title={EVENT_PAGE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default: {
      // Posted minutes hold who came in their People tab, Edit attendance
      // with it, so the page doesn't say it twice (3B3). A chapter that
      // shows readers no attendance has no People tab, and keeps the page's.
      const peopleInTab = minutes.status === "posted" && minutesPeople !== null;
      const editInTab = peopleInTab && minutesPeople?.status === "ready";
      return (
        <>
          <EventHead
            page={page}
            posted={minutes.status === "posted" ? minutes.postedLine : null}
          />
          {page.live || (page.phase === "live" && page.attendanceAction) ? (
            <LiveCard
              live={page.live}
              action={page.attendanceAction}
              onAttend={onAttend}
            />
          ) : page.phase === "past" && page.attendanceAction && !editInTab ? (
            <PastCard
              came={page.cameLine}
              action={page.attendanceAction}
              onAttend={onAttend}
            />
          ) : null}
          <EventMinutes
            minutes={minutes}
            event={{
              id: page.event.id,
              name: page.event.name,
              start: page.event.start_time,
            }}
            people={minutesPeople}
            peopleWaiting={<EventPeople page={page} />}
            onAttend={onAttend}
          />
          {/* Keyed by meeting: a half-typed item, or a change still waiting
              to save, must not carry over to another event. */}
          <EventAgenda key={page.event.id} page={page} />
          {page.excuses && page.excuses.rows.length > 0 ? (
            <EventExcuses eventId={page.event.id} excuses={page.excuses} />
          ) : null}
          <MyExcuse
            eventId={page.event.id}
            mine={page.myExcuse}
            onAsk={onAsk}
          />
          {peopleInTab ? null : <EventPeople page={page} />}
        </>
      );
    }
  }
}

/**
 * The type and Required, the name, when, and the quiet line (R3Event), led
 * by who posted the minutes once they are (R7Meeting). The name is the
 * header's `h1` too, read aloud there, so here it is drawn only.
 */
function EventHead({ page, posted }: { page: Ready; posted: string | null }) {
  const color = eventColorOf(page.type?.color ?? null);
  const meta = [posted, page.meta].filter(Boolean).join(" · ");
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {page.type || page.required ? (
        <div className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
          {page.type ? (
            <span className="fr:flex fr:items-center fr:gap-2">
              {color ? <EventDot type={color} /> : null}
              {page.type.name}
            </span>
          ) : null}
          {page.required ? <Chip>{EVENT_PAGE_COPY.required}</Chip> : null}
        </div>
      ) : null}
      <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
        {page.event.name}
      </p>
      {page.when ? (
        <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
          {page.when}
        </p>
      ) : null}
      {meta ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{meta}</p>
      ) : null}
    </div>
  );
}

/**
 * While it is on: Happening now, who is here, until when (R3Event), and for
 * whoever takes attendance its one white button (R3Phones).
 */
function LiveCard({
  live,
  action,
  onAttend,
}: {
  /** `null` while the organizer's list is still on its way, or failed. */
  live: Ready["live"];
  action: string | null;
  onAttend: () => void;
}) {
  return (
    <section
      aria-label={EVENT_PAGE_WORDS.happeningNow}
      className="fr:flex fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
    >
      <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:items-start fr:gap-1.5">
        <Chip tone="ok">{EVENT_PAGE_WORDS.happeningNow}</Chip>
        {live ? (
          <p className="fr:m-0 fr:text-title fr:text-text">{live.title}</p>
        ) : null}
        {live?.detail ? (
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {live.detail}
          </p>
        ) : null}
      </div>
      {action ? (
        <Button variant="main" onClick={onAttend}>
          {action}
        </Button>
      ) : null}
    </section>
  );
}

/**
 * After it, for whoever takes attendance: how many came, and Edit
 * attendance as the one button (R7Phones' committee chair).
 */
function PastCard({
  came,
  action,
  onAttend,
}: {
  came: string | null;
  action: string;
  onAttend: () => void;
}) {
  return (
    <section
      aria-label={action}
      className="fr:flex fr:items-center fr:gap-4 fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3"
    >
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-body fr:font-semibold fr:text-text">
        {came}
      </p>
      <Button variant="main" onClick={onAttend}>
        {action}
      </Button>
    </section>
  );
}

function EventPageSkeleton() {
  return (
    <Skeleton label={EVENT_PAGE_WORDS.loading}>
      <SkeletonLine />
      <SkeletonLine />
      <SkeletonRow />
      <SkeletonRow />
    </Skeleton>
  );
}
