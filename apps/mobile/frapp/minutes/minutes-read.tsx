import type { ReactNode } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import type {
  MinutesComingUpRow,
  MinutesPartRow,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import { useYoursBoxes } from "@repo/hooks/minutes-page";
import {
  MINUTES_DECISIONS_SHOWN,
  MINUTES_HEADINGS,
  MINUTES_PAGE_COPY,
  type MinutesPart,
} from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Decision } from "@repo/ui/phone/decision";
import { Point, Points } from "@repo/ui/phone/points";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { eventPath, newEventPath, taskPath } from "../shell/places";
import { AtInset } from "@repo/ui/phone/edge";
import { Group } from "@repo/ui/phone/group";
import { Row, RowArrow } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { CutSection } from "./cut-section";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";
import { MeetingStack, PressedMeeting } from "@repo/ui/phone/day-ticket";

const notify = tellNoticeAs("minutes: line");

/**
 * What happened at a meeting, on its page: In short, the reader's own tasks,
 * what is coming up, and what was decided. The rest of the record opens from
 * the rows under it (`MinutesRows`). Web's `MinutesRead`
 * (`apps/web/frapp/minutes/minutes-read.tsx`).
 */
export function MinutesRead({
  minutes: { inShort, yours, comingUp, canAdd, decisions, tabled },
}: {
  minutes: PostedMinutes;
}) {
  const router = useRouter();
  const { hold } = usePaidWriteHold();
  const boxOf = useYoursBoxes(yours, notify, hold !== null);
  return (
    <>
      {inShort ? (
        <MinutesSection title={inShort.heading}>
          <AtInset>
            <Points>
              {inShort.lines.map((line, index) => (
                <Point key={index} words={line} />
              ))}
            </Points>
          </AtInset>
        </MinutesSection>
      ) : null}
      {yours.length > 0 ? (
        <MinutesSection title={MINUTES_HEADINGS.yours} count={yours.length}>
          <TaskStack>
            {yours.map((row) => (
              <PressedTask
                key={row.index}
                track="minutes: your task"
                title={row.title}
                line={row.line ?? undefined}
                late={row.status === "overdue"}
                box={boxOf(row)}
                onOpen={
                  row.taskId
                    ? () => router.push(asRoute(taskPath(row.taskId!)))
                    : undefined
                }
              />
            ))}
          </TaskStack>
        </MinutesSection>
      ) : null}
      <ComingUp rows={comingUp} canAdd={canAdd} />
      {decisions.length > 0 ? (
        <CutSection
          title={MINUTES_HEADINGS.decided}
          count={decisions.length}
          rows={decisions}
          shown={MINUTES_DECISIONS_SHOWN}
        >
          {(shown) => (
            <AtInset style={styles.decisions}>
              {shown.map((decision, index) => (
                <Decision key={index} {...decision} />
              ))}
            </AtInset>
          )}
        </CutSection>
      ) : null}
      {tabled.length > 0 ? (
        <MinutesSection title={MINUTES_HEADINGS.tabled} count={tabled.length}>
          <AtInset style={styles.decisions}>
            {tabled.map((item, index) => (
              <Decision
                key={index}
                outcome="tabled"
                title={item.text}
                text={item.from}
              />
            ))}
          </AtInset>
        </MinutesSection>
      ) : null}
    </>
  );
}

/** One part of the minutes, under its name. */
function MinutesSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <SectionHeader title={title} count={count} />
      {children}
    </View>
  );
}

/**
 * The days a meeting named, as tickets. One on the calendar opens its event;
 * one that isn't has Add, for whoever may make an event.
 */
export function ComingUp({
  rows,
  canAdd = false,
}: {
  rows: readonly MinutesComingUpRow[];
  canAdd?: boolean;
}) {
  const router = useRouter();
  if (rows.length === 0) return null;
  const add = (row: MinutesComingUpRow) => {
    handEventFormPrefill({ name: row.title, date: row.date });
    router.push(newEventPath(row.date));
  };
  return (
    <MinutesSection title={MINUTES_HEADINGS.comingUp} count={rows.length}>
      <MeetingStack>
        {rows.map(({ title, day, line, color: tint, eventId, date }, index) => (
          <PressedMeeting
            key={`${date}-${index}`}
            track="minutes: coming up"
            title={title}
            named={title}
            label={[title, line].filter(Boolean).join(", ")}
            day={day}
            line={line ?? undefined}
            color={tint}
            take={
              canAdd && !eventId
                ? {
                    word: MINUTES_PAGE_COPY.add,
                    label: MINUTES_PAGE_COPY.addLabel(title),
                    track: "minutes: add to calendar",
                    unmet: null,
                    pending: false,
                    onPress: () => add(rows[index]!),
                  }
                : null
            }
            quiet
            onOpen={eventId ? () => router.push(eventPath(eventId)) : undefined}
          />
        ))}
      </MeetingStack>
    </MinutesSection>
  );
}

/** The rest of the record, a row each, which opens on a page of its own. */
export function MinutesRows({
  rows,
  onOpen,
}: {
  rows: readonly MinutesPartRow[];
  onOpen: (part: MinutesPart) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <Group>
      {rows.map(({ part, label, count }) => (
        <Row
          key={part}
          track="minutes: open part"
          size="base"
          title={label}
          onOpen={() => onOpen(part)}
          trailing={
            <View style={styles.trailing}>
              {count ? <Text style={styles.count}>{count}</Text> : null}
              <RowArrow />
            </View>
          }
        />
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[2] },
  decisions: { gap: space[4] },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  count: {
    ...text("label"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
