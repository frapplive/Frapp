"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  isMinutesOwnPart,
  useEventMinutes,
  useMeetingMinutesPart,
  useMinutesPart,
  useMinutesPeople,
  type MinutesOwnPart,
  type MinutesPartPage as MinutesPartData,
  type MinutesTaskRow,
  type TranscriptSpeaker,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventPage,
} from "@repo/hooks/event-page";
import { EVENT_PAGE_TAB_WORDS } from "@repo/hooks/event-page-tabs";
import { Point, Points } from "@repo/ui/web/points";
import {
  MINUTES_PAGE_COPY,
  WEB_ADDRESS_PARAMS,
  meetingPartLine,
  transcriptFind,
  type MinutesNoteLine,
  type MinutesPart,
  type MinutesTopic,
  type TranscriptTurn,
} from "@repo/validation";
import { MinutesTasks } from "../minutes/minutes-tasks";
import { useAddress } from "../shell/use-address";
import { ActionItemTaskPane } from "../tasks/task-form";
import { Chip } from "@repo/ui/web/chip";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { SearchField } from "@repo/ui/web/field";
import { PageName } from "../ui/page-name";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { useOwnPane } from "../ui/pane-frame";
import { meetingAt } from "../shell/opens-as";
import { LitMark } from "@repo/ui/web/lit";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTasks } from "@repo/ui/web/skeleton";
import { AgendaTabPanel, useEventAgendaHere } from "./event-agenda";
import { EventPeople } from "./event-people";
import { MinutesPeople } from "./minutes-people";
import { PersonPress } from "./person-press";
import { AttendanceMarking } from "./take-attendance";
import { usePathname } from "@repo/ui/web/page-move";

const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

/**
 * One part of a meeting on its own page (#7287): its Tasks, Announcements,
 * Discussion by topic, a chapter's officer reports or business, the
 * transcript with its find, and its event's agenda and People. `&part=<part>`
 * on the meeting's address, in the meeting's own pane, so the back arrow and
 * Back go to it; the transcript has an address of its own
 * (`/meetings/<id>/transcript`), to be read beside the minutes. The phone's
 * `apps/mobile/frapp/events/minutes-part.tsx` mirrors it.
 */
export function MinutesPartPage(
  props: { part: MinutesPart } & (
    | { eventId: string; meetingId?: never }
    | { meetingId: string; eventId?: never }
  ),
) {
  return props.meetingId !== undefined ? (
    <MeetingPart meetingId={props.meetingId} part={props.part} />
  ) : (
    <EventPart eventId={props.eventId} part={props.part} />
  );
}

function EventPart({ eventId, part }: { eventId: string; part: MinutesPart }) {
  return isMinutesOwnPart(part) ? (
    <OwnPart eventId={eventId} part={part} />
  ) : (
    <MeetingSide eventId={eventId} part={part} />
  );
}

function OwnPart({ eventId, part }: { eventId: string; part: MinutesOwnPart }) {
  return <MinutesPartPane page={useMinutesPart(eventId, part)} />;
}

/** The agenda, or who came: the event's own, not its minutes'. */
function MeetingSide({
  eventId,
  part,
}: {
  eventId: string;
  part: Exclude<MinutesPart, MinutesOwnPart>;
}) {
  const page = useEventPage(eventId, { fromList: true });
  return (
    <PartPane
      title={EVENT_PAGE_TAB_WORDS[part]}
      from={page.status === "ready" ? page.event.name : null}
      line={
        page.status === "ready"
          ? meetingPartLine(page.event.name, page.when?.day)
          : null
      }
    >
      {page.status === "ready" ? (
        part === "agenda" ? (
          <AgendaPart page={page} />
        ) : page.attendanceAction ? (
          <AttendanceMarking eventId={eventId} />
        ) : (
          <PeoplePart page={page} />
        )
      ) : page.status === "loading" ? (
        <PartBars />
      ) : page.status === "gone" ? (
        <EmptyLine line={EVENT_PAGE_WORDS.gone} />
      ) : (
        <ErrorCard
          title={EVENT_PAGE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      )}
    </PartPane>
  );
}

type ReadyEvent = Extract<EventPage, { status: "ready" }>;

function AgendaPart({ page }: { page: ReadyEvent }) {
  return <AgendaTabPanel agenda={useEventAgendaHere(page)} />;
}

/** Who came as the minutes have it, else the event's own people. */
function PeoplePart({ page }: { page: ReadyEvent }) {
  const minutes = useEventMinutes(page.event.id, { fromList: true });
  const people = useMinutesPeople(
    page,
    minutes.status === "posted" || minutes.status === "draft"
      ? minutes.meeting
      : null,
  );
  return people ? (
    <MinutesPeople people={people} />
  ) : (
    <EventPeople page={page} />
  );
}

/** A part of minutes with no event (#7809). */
function MeetingPart({
  meetingId,
  part,
}: {
  meetingId: string;
  part: MinutesPart;
}) {
  // With no event there is no agenda and nobody marked.
  return isMinutesOwnPart(part) ? (
    <LoosePart meetingId={meetingId} part={part} />
  ) : (
    <MinutesPartPane page={{ status: "gone" }} />
  );
}

function LoosePart({
  meetingId,
  part,
}: {
  meetingId: string;
  part: MinutesOwnPart;
}) {
  return <MinutesPartPane page={useMeetingMinutesPart(meetingId, part).page} />;
}

function MinutesPartPane({ page }: { page: MinutesPartData }) {
  // Make a task (#6062): New task's form on the item, beside the list.
  const [making, setMaking] = useState<MinutesTaskRow | null>(null);
  const ready = page.status === "ready" ? page : null;
  const form = ready ? making : null;
  const place = useOwnPane(form ? `task:${form.index}` : null);
  const { takeMiddle } = useAddress();
  const make = (row: MinutesTaskRow) => {
    takeMiddle();
    setMaking(row);
  };
  const done = () => setMaking(null);
  return (
    <PartPane
      title={ready?.title ?? null}
      from={ready?.eventName ?? null}
      line={ready?.subtitle ?? null}
      covered={form !== null && place === "over"}
      beside={
        ready && form ? (
          <ActionItemTaskPane
            key={form.index}
            meetingId={ready.meetingId}
            row={form}
            place={place}
            back={{ to: ready.title, onBack: done }}
            onClose={done}
            onCreated={done}
          />
        ) : null
      }
    >
      {ready ? (
        <PartRead page={ready} onMakeTask={make} />
      ) : page.status === "loading" ? (
        <PartBars />
      ) : page.status === "error" ? (
        <ErrorCard
          title={MINUTES_PAGE_COPY.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      ) : (
        <EmptyLine line={MINUTES_PAGE_COPY.partGone} />
      )}
    </PartPane>
  );
}

/** A part's page: its name over its meeting's, and the way back there. */
function PartPane({
  title,
  from,
  line,
  covered = false,
  beside,
  children,
}: {
  title: string | null;
  /** The meeting it is of. */
  from: string | null;
  line: string | null;
  /** `beside` has its room. */
  covered?: boolean;
  beside?: ReactNode;
  children: ReactNode;
}) {
  const { close } = useAddress();
  // At an address of its own, its way back is the shell's.
  const own = meetingAt(usePathname() ?? "")?.part === "transcript";
  return (
    <>
      <Pane hidden={covered}>
        <PaneHeader
          title={title ?? MINUTES_PAGE_COPY.title}
          titleHidden
          back={
            own
              ? undefined
              : {
                  to: from ?? MINUTES_PAGE_COPY.title,
                  onBack: () => close([PART_PARAM]),
                }
          }
        />
        <PaneBody>
          {title && line ? <PageName title={title} line={line} /> : null}
          {children}
        </PaneBody>
      </Pane>
      {beside}
    </>
  );
}

function PartBars() {
  return (
    <Skeleton label={MINUTES_PAGE_COPY.loading}>
      <SkeletonTasks />
    </Skeleton>
  );
}

function PartRead({
  page: { body, meetingId },
  onMakeTask,
}: {
  page: Extract<MinutesPartData, { status: "ready" }>;
  onMakeTask: (row: MinutesTaskRow) => void;
}) {
  switch (body.kind) {
    case "tasks":
      return (
        <MinutesTasks
          meetingId={meetingId}
          tasks={body.tasks}
          onMakeTask={onMakeTask}
        />
      );
    case "transcript":
      return <Transcript turns={body.turns} speakers={body.speakers} />;
    case "topics":
      return <Topics topics={body.topics} />;
    default:
      return <Lines lines={body.lines} />;
  }
}

type PointLine = Extract<MinutesNoteLine, { kind: "point" }>;

/** The lines in order, the points that follow each other as one list. */
function runsOf(lines: readonly MinutesNoteLine[]) {
  const runs: (PointLine[] | Exclude<MinutesNoteLine, PointLine>)[] = [];
  for (const line of lines) {
    const last = runs.at(-1);
    if (line.kind !== "point") runs.push(line);
    else if (Array.isArray(last)) last.push(line);
    else runs.push([line]);
  }
  return runs;
}

/** A text part's lines: points as a list, a line with its head leading. */
function Lines({ lines }: { lines: readonly MinutesNoteLine[] }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-2 fr:text-answer fr:text-text">
      {runsOf(lines).map((run, index) =>
        Array.isArray(run) ? (
          <Points key={index}>
            {run.map(({ text, depth }, at) =>
              depth === 1 ? (
                <li key={at} className="fr:pl-6">
                  <Points>
                    <Point words={text} />
                  </Points>
                </li>
              ) : (
                <Point key={at} words={text} />
              ),
            )}
          </Points>
        ) : (
          <p
            key={index}
            className={cn("fr:m-0", run.kind === "topic" && "fr:font-semibold")}
          >
            {run.kind !== "topic" && run.head ? (
              <span className="fr:font-semibold">{`${run.head}: `}</span>
            ) : null}
            {run.text}
          </p>
        ),
      )}
    </div>
  );
}

/** Discussion, read by topic: each topic's title, then what was said under it. */
function Topics({ topics }: { topics: readonly MinutesTopic[] }) {
  return (
    <>
      {topics.map((topic, index) => (
        <section key={index} className="fr:flex fr:flex-col fr:gap-2">
          {topic.title ? (
            <SectionHeader size="title" title={topic.title} />
          ) : null}
          <Lines lines={topic.lines} />
        </section>
      ))}
    </>
  );
}

/**
 * The transcript (R15Meetings): a find that keeps only the turns that say
 * it, the words marked, then each turn with its speaker leading, a member's
 * face where the voice is named and a plain chip for "Speaker 4". Times
 * aren't drawn: the stored transcript has none (#6449).
 */
function Transcript({
  turns,
  speakers,
}: {
  turns: readonly TranscriptTurn[];
  speakers: ReadonlyMap<string, TranscriptSpeaker>;
}) {
  const [query, setQuery] = useState("");
  const found = transcriptFind(turns, query);
  return (
    <>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={MINUTES_PAGE_COPY.transcript.find}
      />
      {found.length === 0 ? (
        <EmptyLine line={MINUTES_PAGE_COPY.transcript.noMatch(query)} />
      ) : (
        <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-4 fr:p-0">
          {found.map((turn) => (
            <li key={turn.index} className="fr:flex fr:flex-col fr:gap-1">
              {turn.speaker ? (
                <Speaker
                  name={turn.speaker}
                  member={speakers.get(turn.speaker) ?? null}
                />
              ) : null}
              <p className="fr:m-0 fr:text-answer fr:text-text">
                {turn.pieces.map((piece, index) =>
                  piece.found ? (
                    <LitMark key={index} tight>
                      {piece.text}
                    </LitMark>
                  ) : (
                    <Fragment key={index}>{piece.text}</Fragment>
                  ),
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

function Speaker({
  name,
  member,
}: {
  name: string;
  member: TranscriptSpeaker | null;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  if (!member)
    return (
      <div className="fr:self-start">
        <Chip label={name} />
      </div>
    );
  return (
    <div>
      <PersonPress userId={member.userId} name={name}>
        <span className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:font-semibold fr:text-text">
          <Face
            name={name}
            src={member.avatarUrl}
            tint={avatarTintFor(member.userId)}
            size="small"
          />
          {name}
        </span>
      </PersonPress>
    </div>
  );
}
