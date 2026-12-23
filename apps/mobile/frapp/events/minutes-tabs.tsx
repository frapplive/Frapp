import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  type MinutesComingUpRow,
  type MinutesDecisionRow,
  type MinutesPartRow,
  type MinutesPeople,
  type MinutesTaskRow,
  type MinutesTasksFilter,
  type MinutesYoursRow,
  type DraftMinutes,
  type PostedMinutes,
  type TabbedMinutes,
} from "@repo/hooks/event-minutes";
import {
  minutesComingUpMeta,
  minutesPeopleSections,
  minutesTabEntries,
  minutesTabsShown,
  minutesTasksView,
  useMinutesItemTask,
  useMinutesCanAddEvents,
  useMinutesDecisionsOpened,
  useMinutesShownRows,
  withDraftActionItem,
} from "@repo/hooks/minutes-tabs-view";
import {
  MINUTES_DECISIONS_SHOWN,
  MINUTES_PEOPLE_SHOWN,
  MINUTES_PERSON_STATUS,
  MINUTES_TASKS_SHOWN,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  MINUTES_YOURS_STATUS,
  MINUTES_DRAFT_COPY,
  MEETING_TELL_MESSAGE_MAX_LENGTH,
  MINUTES_EDITOR_COPY,
  withTellMessage,
  withTellRecipient,
  withoutTell,
  type ActionItemWho,
  type MeetingActionItem,
  type MinutesDraftTaskRow,
  type MinutesDraftTellRow,
  type MinutesPart,
  type MinutesTab,
  actionItemWhoOf,
  withActionItemWho,
} from "@repo/validation";
import { handEventFormPrefill } from "@repo/chat-core/event-form";
import { asRoute } from "@/lib/href";
import {
  eventPath,
  makeTaskOfItemPath,
  newEventPath,
  taskPath,
} from "../shell/places";
import { color, radius, size, space, text } from "../theme";
import { IconButton } from "../ui/button";
import { DateField } from "../ui/date-field";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { FilterButton } from "../ui/filter-button";
import { TextArea } from "../ui/field";
import { MoreMenu } from "../ui/menu";
import { Sheet } from "../ui/sheet";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice, type SegmentOption } from "../ui/segments";
import { Chip } from "../ui/chip";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { Symbol } from "../ui/symbol";
import { errorToast, toast, toastLine } from "../ui/toast";
import { ActionItemWhoChip } from "./action-item-who";
import { handActionItemTask } from "./suggestion-change";
import { TellRecipientChip } from "./tell-recipient";

export { minutesTabsShown };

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
 * Edit attendance is a row in the screen's ⋯ once the meeting is over
 * (#7976), so People draws no button for it.
 *
 * The author's own draft is reviewed under the same tabs before it posts
 * (3B7, #7289; R7Phones 8): Summary and Notes as they will read, Coming up
 * read only, and Tasks as the action items stand, each with its who and its
 * date to set, saved through the draft's editor (`DraftMinutes.editor`).
 */
export function minutesTabPanels({
  minutes,
  people,
  onOpenPart,
}: {
  minutes: TabbedMinutes;
  /** `null` where the chapter shows readers no attendance: no People tab. */
  people: MinutesPeople | null;
  onOpenPart: (part: MinutesPart) => void;
}): {
  tabs: readonly MinutesTab[];
  /** Each tab's name, and a draft's Tasks count of what has nobody yet. */
  entries: (SegmentOption<MinutesTab> & { content: ReactNode })[];
} {
  const content = {
    summary: (
      <MinutesSummary summary={minutes.summary} draft={"editor" in minutes} />
    ),
    notes: <MinutesNotes notes={minutes.notes} onOpenPart={onOpenPart} />,
    tasks:
      "editor" in minutes ? (
        <DraftTasksTab minutes={minutes} />
      ) : (
        <MinutesTasksTab meetingId={minutes.meeting.id} tasks={minutes.tasks} />
      ),
    people: people ? <MinutesPeopleTab people={people} /> : null,
  } satisfies Record<MinutesTab, ReactNode>;
  return {
    tabs: minutesTabsShown(minutes.tabs, people),
    entries: minutesTabEntries(minutes, people).map(
      ({ value, label, unassigned }) => ({
        value,
        label,
        // A draft's Tasks counts what has nobody yet, in the warning colour.
        ...(unassigned !== null
          ? { count: unassigned, countTone: "warn" as const }
          : {}),
        content: <View style={styles.tab}>{content[value]}</View>,
      }),
    ),
  };
}

/**
 * Summary (R7Phones 2): yours, In short, Coming up. A draft's Coming up is
 * read only: nothing goes on the calendar before it posts.
 */
function MinutesSummary({
  summary,
  draft = false,
}: {
  summary: TabbedMinutes["summary"];
  draft?: boolean;
}) {
  const canAddEvents = useMinutesCanAddEvents(draft);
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
      meta={minutesComingUpMeta(row)}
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
  notes: TabbedMinutes["notes"];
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
  const { isOpen, toggle } = useMinutesDecisionsOpened();
  const { visible, cuts, moreLabel, toggleAll } = useMinutesShownRows(
    decisions,
    MINUTES_DECISIONS_SHOWN,
  );
  return (
    <View>
      <SectionHeader
        title={MINUTES_PAGE_COPY.decisions}
        count={decisions.length}
      />
      <Group>
        {visible.map((decision, index) => (
          <DecisionRow
            key={index}
            decision={decision}
            open={isOpen(index)}
            onToggle={() => toggle(index)}
          />
        ))}
      </Group>
      {cuts ? (
        <View style={styles.more}>
          <LinkButton
            track="minutes-tabs: more label"
            label={moreLabel}
            onPress={toggleAll}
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
function MinutesTasksTab({
  meetingId,
  tasks,
}: {
  meetingId: string;
  tasks: PostedMinutes["tasks"];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<MinutesTasksFilter>("all");
  // Make a task opens New task's own screen over the meeting, so Back
  // comes here again (`suggestion-change.ts`).
  const onMakeTask = (row: MinutesTaskRow) => {
    handActionItemTask({ meetingId, row });
    router.push(asRoute(makeTaskOfItemPath()));
  };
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
  const { sections, options } = minutesTasksView(tasks, filter);
  const filterButton = (
    <FilterButton form="worded" count={filter === "mine" ? 1 : 0}>
      <Choice<MinutesTasksFilter>
        track="minutes-tabs: whose"
        label={copy.whose}
        options={options}
        value={filter}
        onChange={setFilter}
      />
    </FilterButton>
  );
  return (
    <>
      {filter === "mine" ? (
        <View style={styles.filterLine}>
          <Text style={styles.filterWords}>{copy.mineOnly}</Text>
          <LinkButton
            track="minutes-tabs: show all"
            size="meta"
            label={MINUTES_PAGE_COPY.showAll(tasks.total)}
            onPress={() => setFilter("all")}
          />
        </View>
      ) : null}
      {tasks.total === 0 ? <EmptyLine line={copy.none} /> : null}
      {sections.map((section) =>
        section.rows.length > 0 || section.filterable ? (
          <CutSection
            key={`${section.key}-${filter}`}
            title={section.title}
            count={section.count}
            action={section.filterable ? filterButton : undefined}
            rows={section.rows}
            shown={MINUTES_TASKS_SHOWN}
            render={(row) =>
              row.makeable ? (
                <MakeableTaskRow
                  key={row.index}
                  meetingId={meetingId}
                  row={row}
                  onMakeTask={() => onMakeTask(row)}
                />
              ) : (
                <TaskRow key={row.index} row={row} />
              )
            }
          />
        ) : null,
      )}
    </>
  );
}

/**
 * A draft's Tasks (R7Phones 8, R7Draft): To tell, the messages Post sends
 * first (#7531), then Assigned, the items that become tasks when it posts,
 * then Suggested tasks, which have nobody yet (their count in the warning
 * colour). Three show in
 * each, then Show all. A To tell row's recipient is set in place, and its ⋯
 * edits the message in a sheet, makes it a task or removes it; a task row's
 * who and date are set in place, and its ⋯ removes it. Every change is the
 * draft's editor's.
 */
function DraftTasksTab({ minutes }: { minutes: DraftMinutes }) {
  const { tasks, editor } = minutes;
  const items = editor.draft.content.action_items;
  const change = (
    index: number,
    update: (item: MeetingActionItem) => MeetingActionItem | null,
  ) => editor.edit({ action_items: withDraftActionItem(items, index, update) });
  const render = (row: MinutesDraftTaskRow) => {
    const item = items[row.index];
    return item ? (
      <DraftTaskRow
        key={row.index}
        row={row}
        item={item}
        onChange={(next) => change(row.index, () => next)}
        onRemove={() => change(row.index, () => null)}
      />
    ) : null;
  };
  return (
    <>
      {tasks.total === 0 ? <EmptyLine line={MINUTES_DRAFT_COPY.none} /> : null}
      {tasks.tell.length > 0 ? (
        <CutSection
          title={MINUTES_DRAFT_COPY.toTell}
          count={tasks.tell.length}
          rows={tasks.tell}
          shown={MINUTES_TASKS_SHOWN}
          render={(row) => (
            <DraftTellRow
              key={row.index}
              row={row}
              onChange={(update) => change(row.index, update)}
            />
          )}
        />
      ) : null}
      {tasks.named.length > 0 ? (
        <CutSection
          title={MINUTES_DRAFT_COPY.hasSomeone}
          count={tasks.named.length}
          rows={tasks.named}
          shown={MINUTES_TASKS_SHOWN}
          render={render}
        />
      ) : null}
      {tasks.nobody.length > 0 ? (
        <CutSection
          title={MINUTES_DRAFT_COPY.nobodyNamed}
          count={tasks.nobody.length}
          countTone="warn"
          rows={tasks.nobody}
          shown={MINUTES_TASKS_SHOWN}
          render={render}
        />
      ) : null}
    </>
  );
}

/** One of a draft's action items: its words, who, when, and ⋯. */
function DraftTaskRow({
  row,
  item,
  onChange,
  onRemove,
}: {
  row: MinutesDraftTaskRow;
  item: MeetingActionItem;
  onChange: (next: MeetingActionItem) => void;
  onRemove: () => void;
}) {
  return (
    <View style={styles.draftRow}>
      <View style={styles.draftWords}>
        <Text style={styles.draftTitle}>{row.title}</Text>
        <View style={styles.draftChips}>
          <ActionItemWhoChip
            who={actionItemWhoOf(item)}
            label={MINUTES_DRAFT_COPY.who(row.title)}
            onChange={(who) => onChange(withActionItemWho(item, who))}
          />
          <DateField
            size="small"
            label={MINUTES_DRAFT_COPY.due(row.title)}
            placeholder={MINUTES_DRAFT_COPY.addDate}
            value={row.due}
            onChange={(due_date) => onChange({ ...item, due_date })}
          />
        </View>
      </View>
      <MoreMenu
        label={MINUTES_DRAFT_COPY.more(row.title)}
        size="small"
        entries={[
          ...(row.due
            ? [
                {
                  label: MINUTES_EDITOR_COPY.actionItem.removeDue,
                  icon: "removeDate" as const,
                  onSelect: () => onChange({ ...item, due_date: null }),
                },
              ]
            : []),
          {
            label: MINUTES_DRAFT_COPY.remove,
            icon: "delete",
            danger: true,
            onSelect: onRemove,
          },
        ]}
      />
    </View>
  );
}

/**
 * An action item that only tells someone (#7531), as web's `DraftTellRow`:
 * its message, then who it goes to as a chip, and ⋯ to edit the message (in
 * a sheet), make it a task, or remove it.
 */
function DraftTellRow({
  row,
  onChange,
}: {
  row: MinutesDraftTellRow;
  onChange: (
    update: (item: MeetingActionItem) => MeetingActionItem | null,
  ) => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const save = () => {
    if (editing === null || !editing.trim()) return;
    onChange((item) => withTellMessage(item, editing));
    setEditing(null);
  };
  return (
    <View style={styles.draftRow}>
      <View style={styles.draftWords}>
        <Text style={styles.draftTitle}>{row.message}</Text>
        <View style={styles.draftChips}>
          <TellRecipientChip
            row={row}
            onPick={(to) => onChange((item) => withTellRecipient(item, to))}
          />
        </View>
      </View>
      <MoreMenu
        label={MINUTES_DRAFT_COPY.more(row.message)}
        size="small"
        entries={[
          {
            label: MINUTES_DRAFT_COPY.editMessage,
            icon: "edit",
            onSelect: () => setEditing(row.message),
          },
          {
            label: MINUTES_DRAFT_COPY.makeTask,
            icon: "task",
            onSelect: () => onChange(withoutTell),
          },
          {
            label: MINUTES_DRAFT_COPY.remove,
            icon: "delete",
            danger: true,
            onSelect: () => onChange(() => null),
          },
        ]}
      />
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={MINUTES_DRAFT_COPY.editMessage}
        changed={editing !== null && editing !== row.message}
        commit={{
          label: MINUTES_DRAFT_COPY.saveMessage,
          unmet: editing?.trim() ? null : MINUTES_DRAFT_COPY.messageNeeded,
          onPress: save,
        }}
      >
        <TextArea
          value={editing ?? ""}
          onChangeText={setEditing}
          maxLength={MEETING_TELL_MESSAGE_MAX_LENGTH}
          accessibilityLabel={MINUTES_DRAFT_COPY.message}
          placeholder={MINUTES_DRAFT_COPY.message}
          autoFocus
        />
      </Sheet>
    </View>
  );
}

/**
 * A section of rows that shows its first few, then Show all (the minutes'
 * preview rule, `minutesPreviewCuts`): Tasks' and People's sections.
 */
function CutSection<T>({
  title,
  count,
  countTone,
  action,
  rows,
  shown,
  render,
}: {
  title: string;
  count: string | number;
  countTone?: "warn";
  action?: ReactNode;
  rows: readonly T[];
  shown: number;
  render: (row: T) => ReactNode;
}) {
  const { visible, cuts, moreLabel, toggleAll } = useMinutesShownRows(
    rows,
    shown,
  );
  return (
    <View>
      <SectionHeader
        title={title}
        count={count}
        countTone={countTone}
        action={action}
      />
      {rows.length > 0 ? <Group>{visible.map(render)}</Group> : null}
      {cuts ? (
        <View style={styles.more}>
          <LinkButton
            track="minutes-tabs: more label"
            label={moreLabel}
            onPress={toggleAll}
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
 * has it. It opens its task when the marks give the reader its id: one with
 * `tasks:manage`, or the member it went to (#6062).
 */
function TaskRow({ row }: { row: MinutesTaskRow }) {
  const router = useRouter();
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const taskId = row.taskId;
  const event = row.event ?? null;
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
      onOpen={
        event
          ? () => router.push(asRoute(eventPath(event.id)))
          : taskId
            ? () => router.push(asRoute(taskPath(taskId)))
            : undefined
      }
      trailing={
        event ? (
          // It became an event (#8159): the event's chip; the row opens it.
          <Chip
            label={event.name}
            lead={<Symbol name="calendar" size="small" />}
          />
        ) : row.faces.length > 0 ? (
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
 * A Not tasks row, for a reader who may give tasks (#6062), as web's
 * `MakeableTaskRow`: Assign, a people chip whose picks make the task theirs
 * once the finder closes, and ⋯ (a long press too) with Make a task, New
 * task's own screen opened on the item. The row turns into an Open task.
 */
function MakeableTaskRow({
  meetingId,
  row,
  onMakeTask,
}: {
  meetingId: string;
  row: MinutesTaskRow;
  onMakeTask: () => void;
}) {
  const copy = MINUTES_PAGE_COPY.tasks;
  const make = useMinutesItemTask(meetingId);
  const [who, setWho] = useState<ActionItemWho>({ kind: "nobody" });
  const send = async () => {
    const outcome = await make.assign(row, who);
    if (!outcome) return;
    // A refusal keeps the picks, so trying again needs no picking again.
    if (outcome.ok) setWho({ kind: "nobody" });
    if (outcome.ok)
      toast({ line: outcome.line, track: "minutes-tabs: outcome line" });
    else
      errorToast({
        line: toastLine(outcome.line, outcome.detail),
        track: "minutes-tabs: outcome line",
      });
  };
  return (
    <Row
      size="base"
      lead={<TaskCircle overdue={false} />}
      title={row.title}
      meta={row.meta}
      trailing={
        <View style={styles.makeable}>
          <ActionItemWhoChip
            label={copy.assignLabel(row.title)}
            placeholder={copy.assign}
            offerInvited={false}
            who={who}
            onChange={setWho}
            onDone={() => void send()}
            // A tap away or Back is a change of mind: nothing is made.
            onDismiss={() => setWho({ kind: "nobody" })}
          />
          <IconButton
            track="minutes-tabs: make task of"
            symbol="task"
            size="small"
            label={copy.makeTaskOf(row.title)}
            onPress={onMakeTask}
          />
        </View>
      }
    />
  );
}

/**
 * People (R7Phones 4): Didn't come, then Came, each symbol the way they were
 * marked; eight show, then Show all. Whoever takes attendance marks it in
 * People instead (`take-attendance.tsx`), so never reads this.
 */
function MinutesPeopleTab({ people }: { people: MinutesPeople }) {
  const { avatarTintFor } = useMemberDisplayNames();
  const copy = MINUTES_PAGE_COPY.people;
  const sections = minutesPeopleSections(people);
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
  makeable: { flexDirection: "row", alignItems: "center", gap: space[2] },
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
  draftRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[2],
    minHeight: size.row,
    paddingLeft: size.controlInset,
    paddingRight: space[1],
    paddingVertical: space[2.5],
  },
  draftWords: { flex: 1, gap: space[2] },
  draftTitle: { ...text("body", "semibold"), color: color.text },
  draftChips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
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
