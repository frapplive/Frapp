import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type {
  MinutesComingUpRow,
  MinutesDecisionRow,
  MinutesPartRow,
  MinutesYoursRow,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_DECISIONS_SHOWN,
  minutesDecisionsCut,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  MINUTES_YOURS_STATUS,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import { useComingUpTracking } from "@repo/hooks/coming-up-tracking";
import { eventPath, newEventPath, taskPath } from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Tabs } from "../ui/segments";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";

/**
 * A posted meeting's tabs on its event screen (cutover 3B2, #7280;
 * R7Phones 2 and 3), web's `MinutesTabs`
 * (`apps/web/frapp/events/minutes-tabs.tsx`) with its words in its order:
 * Summary, what is the member's and what happened; Notes, the record.
 * Tasks and People join with 3B3 (#7286). What each tab holds is
 * `useEventMinutes` (`@repo/hooks/event-minutes`), which web reads too.
 *
 * A Notes row pushes its part on its own screen (3B4, `minutes-part.tsx`).
 */
export function MinutesTabs({
  minutes,
  tab,
  onTab,
  onOpenPart,
}: {
  minutes: PostedMinutes;
  tab: MinutesTab;
  onTab: (tab: MinutesTab) => void;
  onOpenPart: (part: MinutesPart) => void;
}) {
  const content = {
    summary: <MinutesSummary summary={minutes.summary} />,
    notes: <MinutesNotes notes={minutes.notes} onOpenPart={onOpenPart} />,
    tasks: null,
    people: null,
  } satisfies Record<MinutesTab, ReactNode>;
  return (
    <Tabs<MinutesTab>
      label={MINUTES_PAGE_COPY.tabsLabel(minutes.meeting.event_name)}
      value={tab}
      onChange={onTab}
      tabs={minutes.tabs.map((value) => ({
        value,
        label: MINUTES_TAB_COPY.tabs[value],
        content: <View style={styles.tab}>{content[value]}</View>,
      }))}
    />
  );
}

/** No dates are read for the create check: only who may make an event. */
const NO_DATES: readonly { date: string; text: string }[] = [];

/** Summary (R7Phones 2): yours, In short, Coming up. */
function MinutesSummary({ summary }: { summary: PostedMinutes["summary"] }) {
  const canAddEvents = useComingUpTracking(NO_DATES).canCreateEvents;
  return (
    <>
      {summary.yours.length > 0 ? (
        <View>
          <SectionHeader
            title={MINUTES_TAB_COPY.yours}
            count={summary.yours.length}
          />
          <Group>
            {summary.yours.map((row) => (
              <YoursRow key={row.index} row={row} />
            ))}
          </Group>
        </View>
      ) : null}
      {summary.inShort ? (
        <View>
          <SectionHeader title={summary.inShort.heading} />
          <View style={styles.block}>
            {summary.inShort.lines.map((line, index) => (
              <Bullet key={index} line={line} />
            ))}
          </View>
        </View>
      ) : null}
      {summary.comingUp.length > 0 ? (
        <View>
          <SectionHeader
            title={MINUTES_PAGE_COPY.comingUp}
            count={summary.comingUp.length}
          />
          <Group>
            {summary.comingUp.map((row, index) => (
              <ComingUpRow
                key={`${row.date}-${index}`}
                row={row}
                canAdd={canAddEvents}
              />
            ))}
          </Group>
        </View>
      ) : null}
    </>
  );
}

function Bullet({ line }: { line: string }) {
  return (
    <View style={styles.bullet}>
      <Text style={styles.dot} accessibilityElementsHidden>
        •
      </Text>
      <Text style={styles.bulletText}>{line}</Text>
    </View>
  );
}

/**
 * One of the reader's action items: done or not as its symbol, and the task
 * it became opened on its screen (3A8, #7007), as web's.
 */
function YoursRow({ row }: { row: MinutesYoursRow }) {
  const router = useRouter();
  const { status, word } = MINUTES_YOURS_STATUS[row.status];
  const taskId = row.taskId;
  return (
    <Row
      lead={<StatusSymbol status={status} word={word} />}
      title={row.title}
      meta={row.meta ?? undefined}
      onOpen={taskId ? () => router.push(taskPath(taskId)) : undefined}
    />
  );
}

/**
 * A date the meeting named: its day, what it is, and its event when it has
 * one. One with none offers Add to Calendar (R7Meeting) to whoever may make
 * an event, which opens New event on that day with its words as the name
 * (3A9, #7008), as web's.
 */
function ComingUpRow({
  row,
  canAdd,
}: {
  row: MinutesComingUpRow;
  canAdd: boolean;
}) {
  const router = useRouter();
  const eventId = row.eventId;
  return (
    <Row
      title={row.day}
      meta={
        eventId ? `${row.text} · ${MINUTES_PAGE_COPY.onTheCalendar}` : row.text
      }
      onOpen={eventId ? () => router.push(eventPath(eventId)) : undefined}
      trailing={
        eventId ? (
          <Symbol name="open" tint={color.textFaint} />
        ) : canAdd ? (
          <LinkButton
            label={MINUTES_PAGE_COPY.addToCalendar}
            onPress={() => {
              handEventFormPrefill({ name: row.text, date: row.date });
              router.push(newEventPath(row.date));
            }}
          />
        ) : undefined
      }
    />
  );
}

/** Notes (R7Phones 3): decisions open in place, tabled, then the long parts. */
function MinutesNotes({
  notes,
  onOpenPart,
}: {
  notes: PostedMinutes["notes"];
  onOpenPart: (part: MinutesPart) => void;
}) {
  return (
    <>
      {notes.decisions.length > 0 ? (
        <Decisions decisions={notes.decisions} />
      ) : null}
      {notes.tabled.length > 0 ? (
        <View>
          <SectionHeader
            title={MINUTES_PAGE_COPY.tabled}
            count={notes.tabled.length}
          />
          <Group>
            {notes.tabled.map((item, index) => (
              <Row
                key={index}
                title={item.text}
                meta={item.from || undefined}
              />
            ))}
          </Group>
        </View>
      ) : null}
      {notes.parts.length > 0 ? (
        <Group>
          {notes.parts.map((row) => (
            <PartRow
              key={row.part}
              row={row}
              onOpen={() => onOpenPart(row.part)}
            />
          ))}
        </Group>
      ) : null}
    </>
  );
}

function PartRow({ row, onOpen }: { row: MinutesPartRow; onOpen: () => void }) {
  return (
    <Row
      size="base"
      title={row.label}
      onOpen={onOpen}
      trailing={
        <View style={styles.trailing}>
          {row.count ? <Text style={styles.count}>{row.count}</Text> : null}
          <Symbol name="open" tint={color.textFaint} />
        </View>
      }
    />
  );
}

/**
 * Decisions, each opening in place: the headline, the vote under it, the
 * full text once opened. The first is open; three show, then "Show all N"
 * (R7Phones 3).
 */
function Decisions({ decisions }: { decisions: MinutesDecisionRow[] }) {
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [all, setAll] = useState(false);
  const cuts = minutesDecisionsCut(decisions.length);
  const shown =
    all || !cuts ? decisions : decisions.slice(0, MINUTES_DECISIONS_SHOWN);
  const toggle = (index: number) =>
    setOpened((now) => {
      const next = new Set(now);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  return (
    <View>
      <SectionHeader
        title={MINUTES_PAGE_COPY.decisions}
        count={decisions.length}
      />
      <Group>
        {shown.map((decision, index) => (
          <DecisionRow
            key={index}
            decision={decision}
            open={opened.has(index)}
            onToggle={() => toggle(index)}
          />
        ))}
      </Group>
      {cuts ? (
        <View style={styles.more}>
          <LinkButton
            label={
              all
                ? MINUTES_PAGE_COPY.showFewer
                : MINUTES_PAGE_COPY.showAll(decisions.length)
            }
            onPress={() => setAll(!all)}
          />
        </View>
      ) : null}
    </View>
  );
}

function DecisionRow({
  decision,
  open,
  onToggle,
}: {
  decision: MinutesDecisionRow;
  open: boolean;
  onToggle: () => void;
}) {
  // A decision with nothing more to read than its headline doesn't open.
  const opens = decision.text !== null;
  const head = (
    <>
      <View style={styles.decisionWords}>
        <Text style={styles.decisionTitle}>{decision.title}</Text>
        {decision.vote ? (
          <Text style={styles.decisionVote}>{decision.vote}</Text>
        ) : null}
      </View>
      {opens ? (
        <View style={open ? styles.chevronOpen : undefined}>
          <Symbol name="expand" tint={color.textFaint} />
        </View>
      ) : null}
    </>
  );
  return (
    <View>
      {opens ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            decision.vote
              ? `${decision.title}, ${decision.vote}`
              : decision.title
          }
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          style={({ pressed }) => [
            styles.decisionHead,
            pressed && styles.pressed,
          ]}
        >
          {head}
        </Pressable>
      ) : (
        <View style={styles.decisionHead}>{head}</View>
      )}
      {opens && open ? (
        <Text style={styles.decisionText}>{decision.text}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tab: { gap: space[5] },
  block: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    padding: space[3],
    gap: space[2],
  },
  bullet: { flexDirection: "row", gap: space[2] },
  dot: { ...text("body"), color: color.textFaint },
  bulletText: { ...text("body"), color: color.text, flex: 1 },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  count: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
  more: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
  decisionHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[2.5],
  },
  pressed: { backgroundColor: color.fillHover },
  decisionWords: { flex: 1, gap: space[0.5] },
  decisionTitle: { ...text("body", "semibold"), color: color.text },
  decisionVote: { ...text("meta"), color: color.textMuted },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  decisionText: {
    ...text("label"),
    color: color.textMuted,
    paddingHorizontal: size.controlInset,
    paddingBottom: space[3],
  },
});
