"use client";

import { Fragment, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  minutesOpening,
  minutesOpeningWebHref,
  useMemberDisplayNames,
} from "@repo/hooks";
import {
  useMeetingMinutesPart,
  useMinutesPart,
  type MinutesPartPage as MinutesPartData,
  type TranscriptSpeaker,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_PAGE_COPY,
  WEB_ADDRESS_PARAMS,
  transcriptFind,
  type MinutesNoteLine,
  type MinutesPart,
  type MinutesTopic,
  type TranscriptTurn,
} from "@repo/validation";
import { closeAddress } from "@/lib/address/address";
import { CHAT_PATH, PLACE_PATHS, shellPage } from "../shell/pages";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";

const PART_PARAM = WEB_ADDRESS_PARAMS.events.part;

/**
 * A part of a meeting's posted minutes on its own page (cutover 3B4, #7287;
 * R15Meetings, "The transcript"): Announcements, Discussion by topic, a
 * chapter's officer reports or business, or the transcript with its find.
 * At `/events?event=<id>&part=<part>` (or `?meeting=<id>&part=` for
 * minutes with no event, #7809), pushed from its Notes row, so the
 * back arrow (to the meeting) and Back go to the tab it was opened from.
 * The phone's `apps/mobile/frapp/events/minutes-part.tsx` mirrors it.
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
  return <PartPane page={useMinutesPart(eventId, part)} />;
}

/**
 * Minutes with no event (#7809): `/events?meeting=<id>&part=<part>`.
 * Minutes that have an event now, or are a draft, take the part on to
 * where they open, as their page does.
 */
function MeetingPart({
  meetingId,
  part,
}: {
  meetingId: string;
  part: MinutesPart;
}) {
  const router = useRouter();
  const { page, elsewhere } = useMeetingMinutesPart(meetingId, part);
  useEffect(() => {
    if (!elsewhere) return;
    const opening = minutesOpening(elsewhere.id, elsewhere);
    const href = minutesOpeningWebHref(opening);
    router.replace(
      opening.kind === "event"
        ? `${href}&${new URLSearchParams({ [PART_PARAM]: part }).toString()}`
        : href,
    );
  }, [router, elsewhere, part]);
  return <PartPane page={page} />;
}

function PartPane({ page }: { page: MinutesPartData }) {
  const router = useRouter();
  const calendar = shellPage(PLACE_PATHS.calendar);
  const back = () => closeAddress([PART_PARAM]);
  return (
    <Pane>
      <PaneHeader
        title={page.status === "ready" ? page.title : calendar.title}
        back={{
          to: page.status === "ready" ? page.eventName : calendar.title,
          onBack: back,
        }}
        onClose={calendar.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
        <MinutesPartBody page={page} />
      </PaneBody>
    </Pane>
  );
}

function MinutesPartBody({ page }: { page: MinutesPartData }) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={MINUTES_PAGE_COPY.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      );
    case "gone":
      return <EmptyLine>{MINUTES_PAGE_COPY.partGone}</EmptyLine>;
    case "error":
      return (
        <ErrorCard
          title={MINUTES_PAGE_COPY.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default:
      return (
        <>
          <div className="fr:flex fr:flex-col fr:gap-1">
            <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
              {page.title}
            </p>
            <p className="fr:m-0 fr:text-label fr:text-text-muted">
              {page.subtitle}
            </p>
          </div>
          {page.body.kind === "transcript" ? (
            <Transcript turns={page.body.turns} speakers={page.body.speakers} />
          ) : page.body.kind === "topics" ? (
            <Topics topics={page.body.topics} />
          ) : (
            <Lines lines={page.body.lines} />
          )}
        </>
      );
  }
}

/** A text part's lines: points as a list, a line with its head leading. */
function Lines({ lines }: { lines: readonly MinutesNoteLine[] }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-2 fr:text-body fr:text-text">
      {lines.map((line, index) => (
        <NoteLine key={index} line={line} />
      ))}
    </div>
  );
}

function NoteLine({ line }: { line: MinutesNoteLine }) {
  if (line.kind === "topic") {
    return (
      <p className="fr:m-0 fr:text-body fr:font-semibold fr:text-text">{line.text}</p>
    );
  }
  if (line.kind === "point") {
    return (
      <p
        className={cn(
          "fr:m-0 fr:flex fr:gap-2",
          line.depth === 1 && "fr:pl-6",
        )}
      >
        <span aria-hidden="true" className="fr:text-text-faint">
          •
        </span>
        <span className="fr:min-w-0">{line.text}</span>
      </p>
    );
  }
  return (
    <p className="fr:m-0">
      {line.head ? (
        <span className="fr:font-semibold">{`${line.head}: `}</span>
      ) : null}
      {line.text}
    </p>
  );
}

/** Discussion, read by topic: each topic's title, then what was said under it. */
function Topics({ topics }: { topics: readonly MinutesTopic[] }) {
  return (
    <>
      {topics.map((topic, index) => (
        <section key={index} className="fr:flex fr:flex-col fr:gap-2">
          {topic.title ? <SectionHeader title={topic.title} /> : null}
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
        <EmptyLine>{MINUTES_PAGE_COPY.transcript.noMatch(query)}</EmptyLine>
      ) : (
        <ol className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-4 fr:p-0">
          {found.map((turn) => (
            <li key={turn.index} className="fr:flex fr:flex-col fr:gap-1">
              {turn.speaker ? (
                <Speaker name={turn.speaker} member={speakers.get(turn.speaker) ?? null} />
              ) : null}
              <p className="fr:m-0 fr:text-body fr:text-text">
                {turn.pieces.map((piece, index) =>
                  piece.found ? (
                    <mark
                      key={index}
                      className="fr:rounded-mark fr:bg-accent-subtle-bg fr:text-accent-text"
                    >
                      {piece.text}
                    </mark>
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
  if (!member) return <Chip className="fr:self-start">{name}</Chip>;
  return (
    <span className="fr:flex fr:items-center fr:gap-2 fr:text-label fr:font-semibold fr:text-text">
      <Face
        name={name}
        src={member.avatarUrl}
        tint={avatarTintFor(member.userId)}
        size="small"
      />
      {name}
    </span>
  );
}
