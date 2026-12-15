"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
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
  type EventPageFact,
} from "@repo/hooks/event-page";
import {
  MINUTES_CARD_WORDS,
  MINUTES_DRAFT_COPY,
  WEB_ADDRESS_PARAMS,
  minutesTabAddressValue,
} from "@repo/validation";
import { pushAddress, replaceAddress } from "@/lib/address/address";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Button } from "../ui/button";
import { Chip, EventDot, eventColorOf } from "../ui/chip";
import { FactSymbol } from "../ui/fact-symbol";
import type { MenuEntry } from "../ui/menu";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { useEventAgendaHere } from "./event-agenda";
import { EventAttachments } from "./event-attachments";
import { AskExcuseDialog, EventExcuses, MyExcuse } from "./event-excuses";
import {
  MinutesStaleBanner,
  useMinutesFailureToast,
  useMinutesLeaveWarning,
} from "../minutes/minutes-editor";
import {
  SuggestionTaskPane,
  type SuggestionFormSeed,
} from "../tasks/task-form";
import { toast } from "../ui/toast";
import { EventMinutes } from "./event-minutes";
import { EventTabs } from "./event-tabs";
import { openMinutesEditor } from "./minutes-not-yet";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesReadersChip } from "../minutes/minutes-readers";
import type { MeetingMinutes } from "@repo/hooks/use-meetings";
import { S } from "../ui/symbol";
import { SendMinutesPicker } from "./send-minutes-picker";
import { EventPeople } from "./event-people";
import { eventEditorPath, loneEntry, useEventMenu } from "./event-menu";
import { IconButton } from "../ui/icon-button";

/** The one-shot mark a link uses to open Ask to be excused (`?excuse=1`). */
const EXCUSE_PARAM = WEB_ADDRESS_PARAMS.events.excuse;
/** Take / Edit attendance over the event (`?attend=1`, 3A7, #7006). */
const ATTEND_PARAM = WEB_ADDRESS_PARAMS.events.attend;
/** The minutes' tab (`&tab=tasks`). */
const TAB_PARAM = WEB_ADDRESS_PARAMS.events.tab;

type Ready = Extract<EventPageData, { status: "ready" }>;

/**
 * An event's page in the new look (cutover 3A6, #7005; R3Event,
 * R3EventPast, R15Calendar's "Ask to be excused"), at `/events?event=<id>`
 * with the preview on. Everything about the event is here: its head, the
 * live card while it is on, the excuses to decide or the member's own, and
 * its people. What it says, and for whom, is `useEventPage`
 * (`@repo/hooks/event-page`), which the phone's screen reads too.
 *
 * Take attendance (3A7, #7006) is the live card's one white button, for
 * whoever takes it. Once the event is over the page has no main button:
 * people open it to read, so Edit attendance is a row in its ⋯ (#7976).
 * Both open `?attend=1` over this page (`take-attendance.tsx`). Posted
 * minutes add their tabs under the head (`event-minutes.tsx`, #7280), whose
 * People tab then holds who came in place of the past card and the page's
 * own People (3B3, #7286), then the agenda
 * (`event-agenda.tsx`, #7283), and "Edit minutes" to the ⋯ for whoever may
 * edit them (R15: the event's Edit stays the event's), which opens the
 * one-page editor (`/events?minutes=<id>`, 3B6, #7288). Edit opens the
 * event's form (`&edit=1`, 3A9, #7008). Every reader of posted minutes
 * also gets "Send to a channel" in the ⋯ (#7285): it asks where with
 * Forward's picker, and the conversation picked opens with the minutes'
 * card waiting above its composer (`send-minutes-picker.tsx`).
 *
 * The reader's own draft (3B7, #7289; R7Draft) takes the header: Edit opens
 * the one-page editor and Post minutes is the one main button, posting with
 * the named action items made tasks and landing on Tasks; the event's own
 * Edit moves to the ⋯. A suggested task's Change before creating opens New
 * task's form on it in the page's place, and Back comes here again.
 */
export function EventPage({ eventId }: { eventId: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const page = useEventPage(eventId);
  const minutes = useEventMinutes(eventId);
  const minutesPeople = useMinutesPeople(
    page,
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.meeting
      : null,
  );
  const hold = usePaidWriteHold();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const menu = useEventMenu({
    onDeleted: () => router.push(PLACE_PATHS.calendar),
  });
  const [asking, setAsking] = useState(false);
  const [changing, setChanging] = useState<SuggestionFormSeed | null>(null);
  const [sending, setSending] = useState(false);
  const draft = minutes.status === "draft" ? minutes : null;
  const minutesMenu = useMinutesMenu({
    view: "event",
    saveType: draft?.editor.saveType,
    beforeDelete: draft?.editor.revert,
  });
  useMinutesFailureToast(draft?.editor.failure ?? null);
  // A draft saves itself as typing rests; leaving the tab within that pause
  // asks first, as the editor does.
  useMinutesLeaveWarning(!!draft?.editor.dirty);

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
  if (changing) {
    return (
      <SuggestionTaskPane
        seed={changing}
        back={{ to: title, onBack: () => setChanging(null) }}
        onClose={() => setChanging(null)}
        onCreated={() => setChanging(null)}
      />
    );
  }
  const editEvent =
    page.status === "ready" && page.canEdit
      ? () => router.push(eventEditorPath(eventId))
      : null;
  // The minutes' rows fold into the event's ⋯ (#7897): Send to a channel
  // on posted minutes, for anyone who reads them, then the minutes' own
  // (`minutesMenuKeys`: Edit details, Edit minutes, Copy minutes link,
  // Transcript), and Delete minutes last, after the event's Delete. A
  // draft's Edit is the header's button.
  const minutesMeeting =
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.meeting
      : null;
  const minutesParts = minutesMeeting
    ? minutesMenu.entriesFor(minutesMeeting, {
        posting: draft?.editor.posting,
        without: draft ? ["edit"] : [],
      })
    : { rows: [], last: [] };
  const minutesRows: MenuEntry[] = [
    // Edit attendance on a meeting that is over: a row in ⋯, not a main
    // button, since people open it to read its minutes (Paul, 2026-12-14,
    // #7976). The phone's ⋯ holds the same row.
    ...(page.status === "ready" &&
    page.phase === "past" &&
    page.attendanceAction
      ? [
          {
            label: page.attendanceAction,
            icon: <S.attendance />,
            onSelect: () => pushAddress({ [ATTEND_PARAM]: "1" }),
          },
        ]
      : []),
    ...(minutes.status === "posted"
      ? [
          {
            label: MINUTES_CARD_WORDS.sendToChannel,
            icon: <S.messages />,
            onSelect: () => setSending(true),
          },
        ]
      : []),
    ...minutesParts.rows,
  ];
  // The event's Edit is the header's button, except while the reader's
  // draft holds the header: then it is the ⋯'s first row, as on the phone
  // (#5564).
  const more =
    page.status === "ready"
      ? menu.entriesFor(page.event, {
          withEdit: !!draft,
          extra: minutesRows,
          last: minutesParts.last,
        })
      : undefined;
  // A ⋯ of one row is that row's own icon button (#7897).
  const lone = loneEntry(more);
  const loneButton = lone ? (
    <IconButton
      label={lone.label}
      disabled={lone.disabled}
      onClick={lone.onSelect}
    >
      {lone.icon}
    </IconButton>
  ) : null;
  return (
    <Pane>
      <PaneHeader
        title={title}
        back={{
          to: EVENT_PAGE_WORDS.back,
          onBack: () => router.push(PLACE_PATHS.calendar),
        }}
        action={
          page.status === "ready" && draft ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {loneButton}
              <Button
                // A change from the tabs still waiting to save goes first, so
                // the editor opens on it.
                onClick={async () => {
                  await draft.editor.save();
                  openMinutesEditor(draft.meeting.id);
                }}
              >
                {MINUTES_DRAFT_COPY.edit}
              </Button>
              <Button
                variant="main"
                pending={draft.editor.posting}
                onClick={async () => {
                  if (!(await draft.editor.post({ sendMessages: true })))
                    return;
                  toast({ line: MINUTES_DRAFT_COPY.postedToast });
                  // Posted minutes open on Tasks, where the named items now
                  // stand as tasks.
                  replaceAddress({
                    [TAB_PARAM]: minutesTabAddressValue("tasks", draft.tabs),
                  });
                }}
              >
                {draft.editor.posting
                  ? MINUTES_DRAFT_COPY.posting
                  : MINUTES_DRAFT_COPY.post}
              </Button>
            </div>
          ) : editEvent || loneButton ? (
            <div className="fr:flex fr:items-center fr:gap-2">
              {loneButton}
              {editEvent ? (
                <Button unmet={hold.hold} onClick={editEvent}>
                  {EVENT_PAGE_WORDS.edit}
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
        more={lone ? undefined : more}
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <EventPageBody
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={() => setAsking(true)}
          onAttend={() => pushAddress({ [ATTEND_PARAM]: "1" })}
          onChangeSuggestion={setChanging}
        />
      </PaneBody>
      {sending && minutes.status === "posted" ? (
        <SendMinutesPicker
          meeting={minutes.meeting}
          onClose={() => setSending(false)}
        />
      ) : null}
      {menu.dialogs}
      {minutesMenu.dialogs}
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
  onChangeSuggestion,
}: {
  page: EventPageData;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onAttend: () => void;
  onChangeSuggestion: (seed: SuggestionFormSeed) => void;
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
    default:
      return (
        // Keyed by meeting: a half-typed agenda item, or a change still
        // waiting to save, must not carry over to another event.
        <ReadyBody
          key={page.event.id}
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={onAsk}
          onAttend={onAttend}
          onChangeSuggestion={onChangeSuggestion}
        />
      );
  }
}

function ReadyBody({
  page,
  minutes,
  minutesPeople,
  onAsk,
  onAttend,
  onChangeSuggestion,
}: {
  page: Ready;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onAttend: () => void;
  onChangeSuggestion: (seed: SuggestionFormSeed) => void;
}) {
  const agenda = useEventAgendaHere(page);
  // Posted minutes hold who came in their People tab, Edit attendance
  // with it, so the page doesn't say it twice (3B3). A chapter that shows
  // readers no attendance keeps the event's own people in that tab.
  const peopleInTab =
    (minutes.status === "posted" || minutes.status === "draft") &&
    minutesPeople !== null;
  const editInTab = peopleInTab && minutesPeople?.status === "ready";
  return (
    <>
      <EventHead
        page={page}
        posted={
          minutes.status === "posted"
            ? minutes.postedLine
            : minutes.status === "draft"
              ? minutes.savedLine
              : null
        }
        draft={minutes.status === "draft"}
        readersMeeting={
          minutes.status === "posted" || minutes.status === "draft"
            ? minutes.meeting
            : null
        }
      />
      <EventAttachments links={page.attachments} />
      {minutes.status === "draft" ? (
        <MinutesStaleBanner editor={minutes.editor} />
      ) : null}
      {page.live || (page.phase === "live" && page.attendanceAction) ? (
        <LiveCard
          live={page.live}
          action={page.attendanceAction}
          onAttend={onAttend}
        />
      ) : page.phase === "past" && page.cameLine && !editInTab ? (
        <PastCard came={page.cameLine} />
      ) : null}
      <EventMinutes
        minutes={minutes}
        event={{
          id: page.event.id,
          name: page.event.name,
          start: page.event.start_time,
        }}
        onChangeSuggestion={onChangeSuggestion}
      />
      {page.excuses && page.excuses.rows.length > 0 ? (
        <EventExcuses eventId={page.event.id} excuses={page.excuses} />
      ) : null}
      <MyExcuse
        eventId={page.event.id}
        mine={page.myExcuse}
        onAsk={onAsk}
      />
      <EventTabs
        eventName={page.event.name}
        agenda={agenda}
        minutes={minutes}
        minutesPeople={minutesPeople}
        people={<EventPeople page={page} />}
      />
    </>
  );
}

/**
 * The type and Required, the name, when, and the quiet line (R3Event), led
 * by who posted the minutes once they are (R7Meeting). The name is the
 * header's `h1` too, read aloud there, so here it is drawn only.
 */
function EventHead({
  page,
  posted,
  draft,
  readersMeeting,
}: {
  page: Ready;
  posted: string | null;
  /** The reader's own draft: its chip by the type (R7Draft). */
  draft: boolean;
  /**
   * Posted minutes, or the reader's own draft: the lock chip naming who
   * can (and will) read them (#7891), so Post in the header is never a
   * blind one.
   */
  readersMeeting: Pick<MeetingMinutes, "id"> | null;
}) {
  const color = eventColorOf(page.type?.color ?? null);
  const meta = [posted, page.meta].filter(Boolean).join(" · ");
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {page.type || page.facts.length > 0 || draft || readersMeeting ? (
        <div className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:text-text-muted">
          {page.type ? (
            <span className="fr:flex fr:items-center fr:gap-2">
              {color ? <EventDot type={color} /> : null}
              {page.type.name}
            </span>
          ) : null}
          {page.facts.length > 0 ? (
            <span className="fr:flex fr:items-center">
              {page.facts.map((fact) => (
                <FactSymbol
                  key={fact.kind}
                  icon={FACT_ICONS[fact.kind]}
                  word={fact.word}
                  label={fact.label}
                />
              ))}
            </span>
          ) : null}
          {draft ? <Chip>{MINUTES_DRAFT_COPY.badge}</Chip> : null}
          {readersMeeting ? (
            <MinutesReadersChip meeting={readersMeeting} />
          ) : null}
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
      {page.description ? (
        <p className="fr:m-0 fr:mt-2 fr:whitespace-pre-wrap fr:text-body fr:text-text">
          {page.description}
        </p>
      ) : null}
    </div>
  );
}

/** Each fact's symbol (#7897); the phone draws the same kinds. */
const FACT_ICONS: Record<EventPageFact["kind"], ReactNode> = {
  required: <S.attendance />,
  repeats: <S.repeat />,
  points: <S.points />,
  tentative: <S.help />,
  calendarOnly: <S.calendar />,
};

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
 * After it, for whoever takes attendance: how many came. Edit attendance is
 * a row in the event's ⋯, not a button here: people open a meeting that is
 * over to read it (Paul, 2026-12-14, #7976).
 */
function PastCard({ came }: { came: string }) {
  return (
    <section className="fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-control-inset fr:py-3">
      <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">
        {came}
      </p>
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
