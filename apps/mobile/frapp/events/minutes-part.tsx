import { Fragment, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { minutesOpening, useMemberDisplayNames } from "@repo/hooks";
import {
  isMinutesOwnPart,
  meetingPartLine,
  useEventMinutes,
  useMeetingMinutesPart,
  useMinutesPart,
  useMinutesPeople,
  type MinutesOwnPart,
  type MinutesPartPage as MinutesPartData,
  type TranscriptSpeaker,
} from "@repo/hooks/event-minutes";
import {
  EVENT_PAGE_WORDS,
  useEventPage,
  type EventPage,
} from "@repo/hooks/event-page";
import { EVENT_PAGE_TAB_WORDS } from "@repo/hooks/event-page-tabs";
import {
  MINUTES_PAGE_COPY,
  transcriptFind,
  type MinutesNoteLine,
  type MinutesPart,
  type MinutesTopic,
  type TranscriptTurn,
} from "@repo/validation";
import { color, radius, space, text } from "@repo/theme/phone";
import { Point } from "@repo/ui/phone/points";
import { asRoute } from "@/lib/href";
import { MinutesTasks } from "../minutes/minutes-tasks";
import { minutesOpeningRoute } from "../resources/open-file";
import { GoneScreen } from "../shell/gone-screen";
import { minutesPartPath } from "../shell/places";
import { Chip } from "@repo/ui/phone/chip";
import { AtInset } from "@repo/ui/phone/edge";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { useAccent } from "@repo/ui/phone/around";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonTasks } from "@repo/ui/phone/skeleton";
import { AgendaTabPanel, useEventAgendaHere } from "./event-agenda";
import { EventPeople } from "./event-people";
import { MinutesPeople } from "./minutes-people";
import { AttendanceMarking } from "./take-attendance";

/**
 * One part of a meeting on its own screen (#7287), web's `MinutesPartPage`
 * (`apps/web/frapp/events/minutes-part.tsx`): its Tasks, Announcements,
 * Discussion by topic, a chapter's officer reports or business, the
 * transcript with its find, and its event's agenda and People. Pushed at
 * `/minutes-part?id=<event>&part=<part>` (`minutesPartPath`) from its row,
 * so back goes to the meeting.
 */
export function MinutesPartScreen(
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
  return <PartScreen page={useMinutesPart(eventId, part)} />;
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
  const ready = page.status === "ready" ? page : null;
  return (
    <Screen
      refreshable
      bar={{ backTo: ready?.event.name }}
      header={
        <Header
          title={EVENT_PAGE_TAB_WORDS[part]}
          line={
            ready
              ? meetingPartLine(ready.event.name, ready.when?.day)
              : undefined
          }
        />
      }
    >
      <View style={styles.body}>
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
      </View>
    </Screen>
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

/**
 * Minutes with no event (#7809): `/minutes-part?meeting=<id>&part=`.
 * Minutes that have an event now, or are a draft, take the part on to
 * where they open, in this screen's place, as their screen does.
 */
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
    <GoneScreen line={MINUTES_PAGE_COPY.partGone} />
  );
}

function LoosePart({
  meetingId,
  part,
}: {
  meetingId: string;
  part: MinutesOwnPart;
}) {
  const router = useRouter();
  const { page, elsewhere } = useMeetingMinutesPart(meetingId, part);
  useEffect(() => {
    if (!elsewhere) return;
    const opening = minutesOpening(elsewhere.id, elsewhere);
    router.replace(
      asRoute(
        opening.kind === "event"
          ? minutesPartPath(opening.eventId, part)
          : minutesOpeningRoute(opening),
      ),
    );
  }, [router, elsewhere, part]);
  return <PartScreen page={page} />;
}

function PartScreen({ page }: { page: MinutesPartData }) {
  const [find, setFind] = useState("");
  const ready = page.status === "ready" ? page : null;
  return (
    <Screen
      bar={{
        backTo: ready?.eventName,
        search:
          ready?.body.kind === "transcript"
            ? {
                value: find,
                onChange: setFind,
                placeholder: MINUTES_PAGE_COPY.transcript.find,
              }
            : null,
      }}
      header={<Header title={ready?.title} line={ready?.subtitle} />}
    >
      <View style={styles.body}>
        <MinutesPartBody page={page} find={find} />
      </View>
    </Screen>
  );
}

function MinutesPartBody({
  page,
  find,
}: {
  page: MinutesPartData;
  /** What is typed in a transcript's search. */
  find: string;
}) {
  switch (page.status) {
    case "loading":
      return <PartBars />;
    case "gone":
      return <EmptyLine line={MINUTES_PAGE_COPY.partGone} />;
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
      return <PartRead page={page} find={find} />;
  }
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
  find,
}: {
  page: Extract<MinutesPartData, { status: "ready" }>;
  find: string;
}) {
  switch (body.kind) {
    case "tasks":
      return <MinutesTasks meetingId={meetingId} tasks={body.tasks} />;
    case "transcript":
      return (
        <Transcript turns={body.turns} speakers={body.speakers} query={find} />
      );
    case "topics":
      return <Topics topics={body.topics} />;
    default:
      return <Lines lines={body.lines} />;
  }
}

/** A text part's lines: points as a list, a line with its head leading. */
function Lines({ lines }: { lines: readonly MinutesNoteLine[] }) {
  return (
    <AtInset style={styles.lines}>
      {lines.map((line, index) => (
        <NoteLine key={index} line={line} />
      ))}
    </AtInset>
  );
}

function NoteLine({ line }: { line: MinutesNoteLine }) {
  if (line.kind === "topic") {
    return <Text style={styles.topicLine}>{line.text}</Text>;
  }
  if (line.kind === "point") {
    return (
      <View style={line.depth === 1 && styles.pointDeep}>
        <Point words={line.text} />
      </View>
    );
  }
  return (
    <Text style={styles.line}>
      {line.head ? (
        <Text style={styles.lineHead}>{`${line.head}: `}</Text>
      ) : null}
      {line.text}
    </Text>
  );
}

/** Discussion, read by topic: each topic's title, then what was said under it. */
function Topics({ topics }: { topics: readonly MinutesTopic[] }) {
  return (
    <>
      {topics.map((topic, index) => (
        <View key={index} style={styles.topic}>
          {topic.title ? <SectionHeader title={topic.title} /> : null}
          <Lines lines={topic.lines} />
        </View>
      ))}
    </>
  );
}

/**
 * The transcript (R15Meetings): the bar's find keeps only the turns that say
 * it, the words marked as chat's search marks them, then each turn with its
 * speaker leading, a member's face where the voice is named and a plain
 * chip for "Speaker 4". Times aren't drawn: the stored transcript has none
 * (#6449).
 */
function Transcript({
  turns,
  speakers,
  query,
}: {
  turns: readonly TranscriptTurn[];
  speakers: ReadonlyMap<string, TranscriptSpeaker>;
  query: string;
}) {
  const accent = useAccent();
  const mark = { backgroundColor: accent.subtleBg, color: accent.text };
  const found = transcriptFind(turns, query);
  return (
    <>
      {found.length === 0 ? (
        <EmptyLine line={MINUTES_PAGE_COPY.transcript.noMatch(query)} />
      ) : (
        <AtInset style={styles.turns}>
          {found.map((turn) => (
            <View key={turn.index} style={styles.turn}>
              {turn.speaker ? (
                <Speaker
                  name={turn.speaker}
                  member={speakers.get(turn.speaker) ?? null}
                />
              ) : null}
              <Text style={styles.line}>
                {turn.pieces.map((piece, index) =>
                  piece.found ? (
                    <Text key={index} style={[styles.mark, mark]}>
                      {piece.text}
                    </Text>
                  ) : (
                    <Fragment key={index}>{piece.text}</Fragment>
                  ),
                )}
              </Text>
            </View>
          ))}
        </AtInset>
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
  if (!member) {
    return (
      <View style={styles.chip}>
        <Chip label={name} />
      </View>
    );
  }
  return (
    <View style={styles.speaker}>
      <Face
        name={name}
        src={member.avatarUrl}
        tint={avatarTintFor(member.userId)}
        size="small"
      />
      <Text style={styles.speakerName}>{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  lines: { gap: space[2] },
  topic: { gap: space[2] },
  topicLine: { ...text("answer", "semibold"), color: color.text },
  pointDeep: { paddingLeft: space[6] },
  line: { ...text("answer"), color: color.text },
  lineHead: { ...text("answer", "semibold") },
  turns: { gap: space[4] },
  turn: { gap: space[1] },
  chip: { alignSelf: "flex-start" },
  speaker: { flexDirection: "row", alignItems: "center", gap: space[2] },
  speakerName: { ...text("label", "semibold"), color: color.text },
  mark: { borderRadius: radius.mark },
});
