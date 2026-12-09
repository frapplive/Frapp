import { useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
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
  MINUTES_PAGE_COPY,
  eventTypeColorKeyOrNull,
  type MinutesPart,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  attendancePath,
  eventEditPath,
  minutesPartPath,
  minutesPath,
} from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { ActionBar } from "../ui/action-bar";
import { Button } from "../ui/button";
import { Chip, EventDot } from "../ui/chip";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { useUnsavedGuard } from "../ui/unsaved-guard";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { EventAgenda } from "./event-agenda";
import { AskExcuseSheet, EventExcuses, MyExcuse } from "./event-excuses";
import { EventMinutes } from "./event-minutes";
import { EventPeople } from "./event-people";
import { useMinutesBarElement } from "./minutes-bar";

type Ready = Extract<EventPageData, { status: "ready" }>;

/**
 * An event's screen on the phone (cutover 3A6, #7005; R3Phones' first three
 * phones, R15Calendar's "Asking to be excused on the phone"), web's
 * `EventPage` (`apps/web/frapp/events/event-page.tsx`) with its words in its
 * order: the head, the live card while it is on, the excuses to decide or
 * the member's own, and the people. What it says, and for whom, is
 * `useEventPage` (`@repo/hooks/event-page`), which web reads too.
 *
 * Pushed at `/x/event?id=<id>` (`eventPath`). `askOnOpen` (a link's
 * `excuse=1`) opens Ask to be excused once, when it can be asked.
 *
 * Take attendance (3A7, #7006) is the action bar's one white button while
 * it is on, beside who is here, and Edit attendance after it, beside who
 * came (R3Phones, R7Phones), for whoever takes it; both push
 * `/x/attendance` (`attendancePath`). While the meeting is on, a note-taker
 * gets the Minutes bar instead (`minutes-bar.tsx`, #7282; R7Phones: "Minutes
 * have one bar"). Posted minutes add their tabs under the head
 * (`event-minutes.tsx`, #7280), whose People tab then holds who came in
 * place of the screen's own People (3B3, #7286), then the agenda (`event-agenda.tsx`,
 * #7283), and "Edit minutes" to the ⋯ for whoever may edit them, as web's,
 * which opens the one-page editor (`minutesPath`, #7288). Minutes not posted
 * yet take the same slot (`minutes-not-yet.tsx`, #7281); notes typed in its
 * start card and not yet stored make the way back ask first. Edit, for
 * whoever may change the event, pushes its form (`eventEditPath`, 3A9,
 * #7008), greyed while the chapter's plan holds writes, as web's.
 */
export function EventScreen({
  eventId,
  askOnOpen = false,
}: {
  eventId: string;
  askOnOpen?: boolean;
}) {
  const router = useRouter();
  const page = useEventPage(eventId);
  const minutes = useEventMinutes(eventId);
  const minutesPeople = useMinutesPeople(
    page,
    minutes.status === "posted" ? minutes.meeting : null,
  );
  const [asking, setAsking] = useState(false);
  const [notesUnsaved, setNotesUnsaved] = useState(false);
  const guard = useUnsavedGuard({ changed: notesUnsaved });
  const hold = usePaidWriteHold();
  // The link's ask waits until the page knows whether one can be asked, then
  // opens once (state set while rendering, as React's "storing information
  // from previous renders" does, so it opens in the same paint).
  const [askWaiting, setAskWaiting] = useState(askOnOpen);
  const offer = page.status === "ready" && page.myExcuse.kind === "offer";
  const settled =
    page.status === "gone" ||
    page.status === "error" ||
    (page.status === "ready" && page.myExcuse.kind !== "none");
  if (askWaiting && settled) {
    setAskWaiting(false);
    if (offer) setAsking(true);
  }

  // While the meeting is on: its Minutes bar, Write and Record (3B8, #7282).
  const minutesBar = useMinutesBarElement(
    page.status === "ready" ? page : null,
  );

  const attend =
    page.status === "ready" && page.attendanceAction
      ? {
          label: page.attendanceAction,
          summary: page.live
            ? { title: page.live.title, meta: page.live.detail || undefined }
            : page.cameLine
              ? { title: page.cameLine }
              : undefined,
        }
      : null;

  return (
    <Screen
      bar={
        minutesBar ??
        (attend ? (
          <ActionBar
            summary={attend.summary}
            main={{
              label: attend.label,
              onPress: () => router.push(attendancePath(eventId)),
            }}
          />
        ) : undefined)
      }
      header={
        <Header
          lead="back"
          backTo={EVENT_PAGE_WORDS.back}
          onLead={() => guard.attempt(() => router.back())}
          thing={page.status === "ready" ? page.event.name : undefined}
          action={
            page.status === "ready" && page.canEdit ? (
              <Button
                size="base"
                label={EVENT_PAGE_WORDS.edit}
                unmet={hold.hold}
                onPress={() => router.push(eventEditPath(eventId))}
              />
            ) : undefined
          }
          more={
            page.status === "ready" &&
            minutes.status === "posted" &&
            minutes.canEdit
              ? [
                  {
                    label: MINUTES_PAGE_COPY.editMinutes,
                    icon: "edit",
                    onSelect: () =>
                      router.push(minutesPath(minutes.meeting.id)),
                  },
                ]
              : undefined
          }
        />
      }
    >
      <View style={styles.body}>
        <EventScreenBody
          page={page}
          minutes={minutes}
          minutesPeople={minutesPeople}
          onAsk={() => setAsking(true)}
          onOpenPart={(part) => router.push(minutesPartPath(eventId, part))}
          onUnsavedNotes={setNotesUnsaved}
        />
      </View>
      {page.status === "ready" ? (
        <AskExcuseSheet
          eventId={eventId}
          subtitle={page.askSubtitle}
          editing={page.myExcuse.kind === "sent" ? page.myExcuse.reason : null}
          open={asking}
          onClose={() => setAsking(false)}
        />
      ) : null}
      {guard.dialog}
    </Screen>
  );
}

function EventScreenBody({
  page,
  minutes,
  minutesPeople,
  onAsk,
  onOpenPart,
  onUnsavedNotes,
}: {
  page: EventPageData;
  minutes: EventMinutesData;
  minutesPeople: MinutesPeople | null;
  onAsk: () => void;
  onOpenPart: (part: MinutesPart) => void;
  onUnsavedNotes: (unsaved: boolean) => void;
}) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={EVENT_PAGE_WORDS.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
        </Skeleton>
      );
    case "gone":
      return <EmptyLine line={EVENT_PAGE_WORDS.gone} />;
    case "error":
      return (
        <View style={styles.inset}>
          <ErrorCard
            title={EVENT_PAGE_WORDS.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        </View>
      );
    default:
      return (
        <>
          <EventHead
            page={page}
            posted={minutes.status === "posted" ? minutes.postedLine : null}
          />
          {page.live ? <LiveCard live={page.live} /> : null}
          <EventMinutes
            minutes={minutes}
            event={{
              id: page.event.id,
              name: page.event.name,
              start: page.event.start_time,
            }}
            people={minutesPeople}
            peopleWaiting={<EventPeople page={page} />}
            onOpenPart={onOpenPart}
            onUnsavedNotes={onUnsavedNotes}
          />
          {/* Keyed by meeting, as web's: nothing half-typed carries over. */}
          <EventAgenda key={page.event.id} page={page} />
          {page.excuses && page.excuses.rows.length > 0 ? (
            <EventExcuses eventId={page.event.id} excuses={page.excuses} />
          ) : null}
          <MyExcuse
            eventId={page.event.id}
            mine={page.myExcuse}
            onAsk={onAsk}
          />
          {/* Posted minutes hold who came in their People tab (3B3); a
              chapter that shows readers no attendance has none. */}
          {minutes.status === "posted" && minutesPeople !== null ? null : (
            <EventPeople page={page} />
          )}
        </>
      );
  }
}

/**
 * The type and Required, the name, when, and the quiet line (R3Phones), led
 * by who posted the minutes once they are (R7Phones 2).
 */
function EventHead({ page, posted }: { page: Ready; posted: string | null }) {
  const dot = eventTypeColorKeyOrNull(page.type?.color ?? null);
  const meta = [posted, page.meta].filter(Boolean).join(" · ");
  return (
    <View style={[styles.inset, styles.head]}>
      {page.type || page.required ? (
        <View style={styles.typeLine}>
          {page.type ? (
            <View style={styles.type}>
              {dot ? <EventDot type={dot} /> : null}
              <Text style={styles.typeName}>{page.type.name}</Text>
            </View>
          ) : null}
          {page.required ? <Chip label={EVENT_PAGE_COPY.required} /> : null}
        </View>
      ) : null}
      <Text accessibilityRole="header" style={styles.name}>
        {page.event.name}
      </Text>
      {page.when ? <Text style={styles.when}>{page.when}</Text> : null}
      {meta ? <Text style={styles.meta}>{meta}</Text> : null}
    </View>
  );
}

/** While it is on: Happening now, who is here, until when (R3Phones). */
function LiveCard({ live }: { live: NonNullable<Ready["live"]> }) {
  return (
    <View
      accessibilityLabel={EVENT_PAGE_WORDS.happeningNow}
      style={[styles.card, styles.live]}
    >
      <Chip tone="ok" label={EVENT_PAGE_WORDS.happeningNow} />
      <Text style={styles.liveTitle}>{live.title}</Text>
      {live.detail ? <Text style={styles.meta}>{live.detail}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1] },
  typeLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
  type: { flexDirection: "row", alignItems: "center", gap: space[2] },
  typeName: { ...text("label"), color: color.textMuted },
  name: { ...text("display"), color: color.text },
  when: { ...text("body", "semibold"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  card: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
  },
  live: { alignItems: "flex-start", gap: space[1.5] },
  liveTitle: { ...text("title"), color: color.text },
});
