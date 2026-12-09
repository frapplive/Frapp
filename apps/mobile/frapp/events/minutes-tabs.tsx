import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  filterMinutesTasks,
  type MinutesComingUpRow,
  type MinutesDecisionRow,
  type MinutesPartRow,
  type MinutesPeople,
  type MinutesTaskRow,
  type MinutesTasksFilter,
  type MinutesYoursRow,
  type PostedMinutes,
} from "@repo/hooks/event-minutes";
import {
  MINUTES_DECISIONS_SHOWN,
  MINUTES_PEOPLE_SHOWN,
  MINUTES_PERSON_STATUS,
  MINUTES_TASKS_SHOWN,
  minutesDecisionsCut,
  minutesPreviewCuts,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  MINUTES_YOURS_STATUS,
  type MinutesPart,
  type MinutesTab,
} from "@repo/validation";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import { useComingUpTracking } from "@repo/hooks/coming-up-tracking";
import { asRoute } from "@/lib/href";
import { eventPath, newEventPath, taskPath } from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { FilterButton } from "../ui/filter-button";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, Tabs } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonRow,
} from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";

/**
 * A posted meeting's tabs on its event screen (cutover 3B2 and 3B3, #7280
 * and #7286; R7Phones 2, 3 and 4), web's `MinutesTabs`
 * (`apps/web/frapp/events/minutes-tabs.tsx`) with its words in its order:
 * Summary, what is the member's and what happened; Notes, the record;
 * Tasks, every task the meeting made; People, who came. What each tab
 * holds is `useEventMinutes` (`@repo/hooks/event-minutes`), which web reads
 * too.
 *
 * A Notes row pushes its part on its own screen (3B4, `minutes-part.tsx`).
 * Edit attendance stays the screen's action bar, beside who came (3A7), so
 * People draws no second button for it.
 */
export function MinutesTabs({
  minutes,
  people,
  peopleWaiting,
  tab,
  onTab,
  onOpenPart,
}: {
  minutes: PostedMinutes;
  /** `null` where the chapter shows readers no attendance: no People tab. */
  people: MinutesPeople | null;
  /** What People draws while the taker's roster is on its way, or failed. */
  peopleWaiting: ReactNode;
  tab: MinutesTab;
  onTab: (tab: MinutesTab) => void;
  onOpenPart: (part: MinutesPart) => void;
}) {
  const content = {
    summary: <MinutesSummary summary={minutes.summary} />,
    notes: <MinutesNotes notes={minutes.notes} onOpenPart={onOpenPart} />,
    tasks: <MinutesTasksTab tasks={minutes.tasks} />,
    people: people ? (
      <MinutesPeopleTab people={people} waiting={peopleWaiting} />
    ) : null,
  } satisfies Record<MinutesTab, ReactNode>;
  return (
    <Tabs<MinutesTab>
      label={MINUTES_PAGE_COPY.tabsLabel(minutes.meeting.event_name)}
      value={tab}
      onChange={onTab}
      tabs={minutesTabsShown(minutes.tabs, people).map((value) => ({
        value,
        label: MINUTES_TAB_COPY.tabs[value],
        content: <View style={styles.tab}>{content[value]}</View>,
      }))}
    />
  );
}

/** No dates are read for the create check: only who may make an event. */
const NO_DATES: readonly { date: string; text: string }[] = [];

/** The tabs drawn: People only where the chapter shows readers attendance. */
export function minutesTabsShown(
  tabs: readonly MinutesTab[],
  people: MinutesPeople | null,
): readonly MinutesTab[] {
  return people ? tabs : tabs.filter((tab) => tab !== "people");
}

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
 * it became, pushed on the new tree's task screen (3A8, #7007) when the
 * reader may, as web's.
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
      onOpen={taskId ? () => router.push(asRoute(taskPath(taskId))) : undefined}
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

/**
 * Tasks (R7Phones 4, R3EventPast): Open with how many are overdue, Done,
 * then what never became a task. Whose tasks is the Filter button's (Paul,
 * 2026-11-24 and 12-01: no switcher over a list); while Mine is on, a line
 * over the list says so with its Show all. Until the marks are read none of
 * it shows: any item may already be a task. As web's `MinutesTasksTab`.
 */
function MinutesTasksTab({ tasks }: { tasks: PostedMinutes["tasks"] }) {
  const [filter, setFilter] = useState<MinutesTasksFilter>("all");
  const copy = MINUTES_PAGE_COPY.tasks;
  if (tasks.status === "loading") {
    return (
      <Skeleton label={copy.loading}>
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  }
  if (tasks.status === "error") {
    return (
      <View style={styles.inset}>
        <ErrorCard
          title={copy.cantLoad}
          error={tasks.error}
          retrying={tasks.retrying}
          onRetry={tasks.retry}
        />
      </View>
    );
  }
  const shown = filterMinutesTasks(tasks, filter);
  const filterButton =
    tasks.mine > 0 ? (
      <FilterButton form="worded" count={filter === "mine" ? 1 : 0}>
        <Choice<MinutesTasksFilter>
          label={copy.whose}
          options={[
            { value: "all", label: copy.everyones, count: tasks.total },
            { value: "mine", label: copy.mine, count: tasks.mine },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </FilterButton>
    ) : undefined;
  const sections = [
    {
      key: "open",
      title: copy.open,
      count:
        shown.overdue > 0
          ? `${shown.open.length} · ${copy.overdue(shown.overdue)}`
          : shown.open.length,
      rows: shown.open,
      // Open always heads the list while there is a Filter to hold.
      action: filterButton,
    },
    { key: "done", title: copy.done, count: shown.done.length, rows: shown.done },
    {
      key: "not-tasks",
      title: copy.notTasks,
      count: shown.notTasks.length,
      rows: shown.notTasks,
    },
  ];
  return (
    <>
      {filter === "mine" ? (
        <View style={styles.filterLine}>
          <Text style={styles.filterWords}>{copy.mineOnly}</Text>
          <LinkButton
            size="meta"
            label={MINUTES_PAGE_COPY.showAll(tasks.total)}
            onPress={() => setFilter("all")}
          />
        </View>
      ) : null}
      {tasks.total === 0 ? <EmptyLine line={copy.none} /> : null}
      {sections.map((section) =>
        section.rows.length > 0 || section.action ? (
          <CutSection
            key={`${section.key}-${filter}`}
            title={section.title}
            count={section.count}
            action={section.action}
            rows={section.rows}
            shown={MINUTES_TASKS_SHOWN}
            render={(row) => <TaskRow key={row.index} row={row} />}
          />
        ) : null,
      )}
    </>
  );
}

/**
 * A section of rows that shows its first few, then Show all (the minutes'
 * preview rule, `minutesPreviewCuts`): Tasks' and People's sections.
 */
function CutSection<T>({
  title,
  count,
  action,
  rows,
  shown,
  render,
}: {
  title: string;
  count: string | number;
  action?: ReactNode;
  rows: readonly T[];
  shown: number;
  render: (row: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const cuts = minutesPreviewCuts(rows.length, shown);
  const visible = all || !cuts ? rows : rows.slice(0, shown);
  return (
    <View>
      <SectionHeader title={title} count={count} action={action} />
      {rows.length > 0 ? <Group>{visible.map(render)}</Group> : null}
      {cuts ? (
        <View style={styles.more}>
          <LinkButton
            label={
              all
                ? MINUTES_PAGE_COPY.showFewer
                : MINUTES_PAGE_COPY.showAll(rows.length)
            }
            onPress={() => setAll(!all)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** The most faces a row stacks at its end. */
const FACES_SHOWN = 3;

/**
 * One action item, as web's `TaskRow`: its task's state as its symbol (the
 * task circle for one never made a task), who and when, the faces of whoever
 * has it. It opens its task only when the marks give the reader its id
 * (`tasks:manage`): a member's own row can't open its task yet (#6449).
 */
function TaskRow({ row }: { row: MinutesTaskRow }) {
  const router = useRouter();
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const taskId = row.taskId;
  return (
    <Row
      size="base"
      lead={
        row.status ? (
          <StatusSymbol {...MINUTES_YOURS_STATUS[row.status]} />
        ) : (
          <TaskCircle overdue={false} />
        )
      }
      title={row.title}
      meta={row.meta}
      onOpen={taskId ? () => router.push(asRoute(taskPath(taskId))) : undefined}
      trailing={
        row.faces.length > 0 ? (
          <FaceStack>
            {row.faces.slice(0, FACES_SHOWN).map((userId) => (
              <Face
                key={userId}
                size="small"
                name={nameFor(userId) ?? null}
                src={avatarFor(userId)}
                tint={avatarTintFor(userId)}
              />
            ))}
          </FaceStack>
        ) : undefined
      }
    />
  );
}

/**
 * People (R7Phones 4): Didn't come, then Came, each symbol the way they were
 * marked; eight show, then Show all. While the taker's roster is on its way,
 * or failed, the screen's own People list stands in, with its skeleton and
 * its retry.
 */
function MinutesPeopleTab({
  people,
  waiting,
}: {
  people: MinutesPeople;
  waiting: ReactNode;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  if (people.status === "waiting") return <>{waiting}</>;
  const copy = MINUTES_PAGE_COPY.people;
  const sections = [
    { key: "missed", title: copy.didntCome, rows: people.missed },
    { key: "came", title: copy.came, rows: people.came },
  ];
  return (
    <>
      {people.missed.length + people.came.length === 0 ? (
        <EmptyLine line={copy.nobody} />
      ) : null}
      {sections.map((section) =>
        section.rows.length > 0 ? (
          <CutSection
            key={section.key}
            title={section.title}
            count={section.rows.length}
            rows={section.rows}
            shown={MINUTES_PEOPLE_SHOWN}
            render={(person) => (
              <Row
                key={person.userId}
                size="base"
                lead={
                  <Face
                    name={person.name}
                    src={person.avatarUrl}
                    tint={avatarTintFor(person.userId)}
                  />
                }
                title={person.name}
                trailing={
                  <StatusSymbol {...MINUTES_PERSON_STATUS[person.status]} />
                }
              />
            )}
          />
        ) : null,
      )}
    </>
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
  inset: { paddingHorizontal: size.screenInset },
  filterLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: size.screenInset,
  },
  filterWords: { ...text("meta"), color: color.textMuted },
  decisionText: {
    ...text("label"),
    color: color.textMuted,
    paddingHorizontal: size.controlInset,
    paddingBottom: space[3],
  },
});
