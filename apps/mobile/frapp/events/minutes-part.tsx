import { Fragment, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { minutesOpening, useMemberDisplayNames } from "@repo/hooks";
import { asRoute } from "@/lib/href";
import { minutesOpeningRoute } from "../resources/open-file";
import { minutesPartPath } from "../shell/places";
import {
  useMeetingMinutesPart,
  useMinutesPart,
  type MinutesPartPage as MinutesPartData,
  type TranscriptSpeaker,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_PAGE_COPY,
  transcriptFind,
  type MinutesNoteLine,
  type MinutesPart,
  type MinutesTopic,
  type TranscriptTurn,
} from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { useAccent } from "../ui/provider";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";

/**
 * A part of a meeting's posted minutes on its own screen (cutover 3B4,
 * #7287; R15Meetings, "The transcript on the phone"), web's
 * `MinutesPartPage` (`apps/web/frapp/events/minutes-part.tsx`):
 * Announcements, Discussion by topic, a chapter's officer reports or
 * business, or the transcript with its find. Pushed at
 * `/minutes-part?id=<event>&part=<part>` (`minutesPartPath`) from its
 * Notes row, so back goes to the meeting.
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
  return <PartScreen page={useMinutesPart(eventId, part)} />;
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

      header={<Header thing={ready?.title} />}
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
      return (
        <Skeleton label={MINUTES_PAGE_COPY.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      );
    case "gone":
      return <EmptyLine line={MINUTES_PAGE_COPY.partGone} />;
    case "error":
      return (
        <View style={styles.inset}>
          <ErrorCard
            title={MINUTES_PAGE_COPY.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        </View>
      );
    default:
      return (
        <>
          <View style={[styles.inset, styles.head]}>
            <Text accessibilityRole="header" style={styles.title}>
              {page.title}
            </Text>
            <Text style={styles.subtitle}>{page.subtitle}</Text>
          </View>
          {page.body.kind === "transcript" ? (
            <Transcript
              turns={page.body.turns}
              speakers={page.body.speakers}
              query={find}
            />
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
    <View style={[styles.inset, styles.lines]}>
      {lines.map((line, index) => (
        <NoteLine key={index} line={line} />
      ))}
    </View>
  );
}

function NoteLine({ line }: { line: MinutesNoteLine }) {
  if (line.kind === "topic") {
    return <Text style={styles.topicLine}>{line.text}</Text>;
  }
  if (line.kind === "point") {
    return (
      <View style={[styles.point, line.depth === 1 && styles.pointDeep]}>
        <Text style={styles.dot} accessibilityElementsHidden>
          •
        </Text>
        <Text style={styles.lineText}>{line.text}</Text>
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
        <View key={index}>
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
        <View style={[styles.inset, styles.turns]}>
          {found.map((turn) => (
            <View key={turn.index} style={styles.turn}>
              {turn.speaker ? (
                <Speaker
                  name={turn.speaker}
                  member={speakers.get(turn.speaker) ?? null}
                />
              ) : null}
              <Text style={styles.lineText}>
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
        </View>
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
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1] },
  title: { ...text("display"), color: color.text },
  subtitle: { ...text("label"), color: color.textMuted },
  lines: { gap: space[2] },
  topicLine: { ...text("body", "semibold"), color: color.text },
  point: { flexDirection: "row", gap: space[2] },
  pointDeep: { paddingLeft: space[6] },
  dot: { ...text("body"), color: color.textFaint },
  lineText: { ...text("body"), color: color.text, flexShrink: 1 },
  line: { ...text("body"), color: color.text },
  lineHead: { ...text("body", "semibold") },
  turns: { gap: space[4] },
  turn: { gap: space[1] },
  chip: { alignSelf: "flex-start" },
  speaker: { flexDirection: "row", alignItems: "center", gap: space[2] },
  speakerName: { ...text("label", "semibold"), color: color.text },
  mark: { borderRadius: radius.mark },
});
