import { router } from "expo-router";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  isHeldPosting,
  type CalendarTaskViewData,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { rowIsOverdue, type TaskRowModel } from "@repo/hooks/task-page";
import { lingerInView, useTaskTicks } from "@repo/hooks/task-ticks";
import {
  taskRowLead,
  tasksViewNothing,
  useNudgeAll,
  useTaskRowClaim,
  useTasksViewSection,
} from "@repo/hooks/use-tasks-view";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { minutesOpeningRoute } from "../resources/open-file";
import { LastYearRowView } from "./last-year";
import { postingPath, taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { ConfirmStep } from "../tasks/task-sheets";
import { size, space } from "../theme";
import { TasksBars } from "./calendar-bars";
import { Button } from "../ui/button";
import { CircleButton, TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { useInFront } from "../ui/header-marks";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { useAccent } from "../ui/provider";
import { useScrollToView } from "../ui/screen";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { dismissToast, errorToast, tellNoticeAs, toast } from "../ui/toast";

const TOASTS = { toast, errorToast, dismissToast };
const TELL_TICKED = tellNoticeAs("tasks-view: tick");

function openTask(taskId: string) {
  router.push(asRoute(taskPath(taskId)));
}

/**
 * Calendar's Tasks view on the phone (3A5, #7004; R2Tasks, R2Given), web's
 * `calendar/tasks-view.tsx` with its words in its order: whose tasks, then
 * for an officer Suggested (#7460), This time last year (#7811) and
 * Waiting on you, the sections, and Up for grabs last. What
 * each scope lists is `calendarTaskView` (`@repo/hooks/calendar-task-view`).
 * A row opens the task's screen and keeps at most one action: the tick on
 * one's own task that asks for no proof, or Claim. A Suggested row opens
 * its minutes' event, where the suggestion card decides each one; a This
 * time last year row opens the form filled in from it, its "..." dismissing
 * it (`last-year.tsx`).
 *
 * `posting` (`?posting=<id>`, #7713) is a posting up for grabs to hold, as
 * web's: its row is drawn on the held grey and selected, its section opens
 * whole, and the screen scrolls to it once.
 *
 * The tick saves at once with Undo, and the row stays, ticked, for a
 * moment before it leaves (`useTaskTicks`, Paul 2026-12-15); a done row's
 * ticked circle takes it back.
 */
export function TasksView({
  view,
  scope,
  onScope,
  posting,
}: {
  view: CalendarTaskViewData;
  scope: TaskViewScope;
  onScope: (scope: TaskViewScope) => void;
  posting?: string;
}) {
  const ticks = useTaskTicks(TELL_TICKED);
  const claims = useTaskRowClaim({
    toasts: TOASTS,
    openTask,
    here: useInFront(),
  });
  const sections = lingerInView(view.sections, ticks.lingering);
  let body;
  if (view.failed) {
    body = (
      <View style={styles.inset}>
        <ErrorCard
          title={TASK_VIEW_WORDS.cantLoad}
          retrying={view.retrying}
          onRetry={view.retry}
        />
      </View>
    );
  } else if (view.loading) {
    body = <TasksBars />;
  } else if (sections.length === 0) {
    body = <EmptyLine line={tasksViewNothing(scope, view)} />;
  } else {
    body = sections.map((section, sectionAt) => (
      <TasksSection
        key={section.key}
        section={section}
        scope={scope}
        sectionAt={sectionAt}
        posting={posting}
        ticks={ticks}
        claims={claims}
      />
    ));
  }
  return (
    <>
      <View style={styles.inset}>
        <Choice
          label={TASK_VIEW_WORDS.scope}
          options={view.scopes}
          value={scope}
          onChange={onScope}
        />
      </View>
      {body}
    </>
  );
}

type Ticks = ReturnType<typeof useTaskTicks>;
type Claims = ReturnType<typeof useTaskRowClaim>;

/** Nudge all on Whole chapter's Overdue heading (`useNudgeAll`). */
function NudgeAll({ nudge }: { nudge: TaskNudgeAll }) {
  const hold = usePaidWriteHold();
  const all = useNudgeAll(nudge, { held: hold.hold !== null, toasts: TOASTS });
  return (
    <>
      <LinkButton
        track={all.label}
        label={all.label}
        disabled={all.disabled}
        onPress={all.ask}
      />
      <ConfirmStep open={all.asking} onClose={all.cancel} {...all.confirm} />
    </>
  );
}

function TasksSection({
  section,
  scope,
  sectionAt,
  posting,
  ticks,
  claims,
}: {
  section: TaskViewSection;
  scope: TaskViewScope;
  sectionAt: number;
  posting?: string;
  ticks: Ticks;
  claims: Claims;
}) {
  const { rows, more } = useTasksViewSection(section, scope, posting);
  return (
    <View>
      <SectionHeader
        title={section.title}
        count={section.count ?? undefined}
        action={
          section.nudgeAll || more ? (
            <View style={styles.headerActions}>
              {section.nudgeAll ? <NudgeAll nudge={section.nudgeAll} /> : null}
              {more ? (
                <LinkButton
                  track="tasks-view: show fewer"
                  label={more.label}
                  onPress={more.toggle}
                />
              ) : null}
            </View>
          ) : undefined
        }
      />
      <Group>
        {rows.map((row, index) => (
          <TaskViewRowView
            key={row.key}
            row={row}
            held={isHeldPosting(row, posting)}
            onTick={
              row.kind === "task"
                ? (task) =>
                    void ticks.tick(task, { row, section, sectionAt, index })
                : undefined
            }
            onUntick={(task) => ticks.untickRow(row.key, task)}
            claims={claims}
          />
        ))}
      </Group>
    </View>
  );
}

function TaskViewRowView({
  row,
  held = false,
  onTick,
  onUntick,
  claims,
}: {
  row: TaskViewRow;
  held?: boolean;
  onTick?: (task: TaskRowModel) => void;
  onUntick: (task: TaskRowModel) => void;
  claims: Claims;
}) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const warm = useWarmRecord();
  // A long press is the task's menu (#8003); a group's acts on every copy.
  const taskId =
    row.kind === "task" || row.kind === "group" ? row.taskId : undefined;
  const menu = useTaskRowMenu(
    taskId,
    row.kind === "group",
    row.kind === "task" && row.tick ? onTick : undefined,
  );
  if (row.kind === "open") {
    return held ? (
      <HeldOpenRow row={row} claims={claims} />
    ) : (
      <OpenRow row={row} claims={claims} />
    );
  }
  if (row.kind === "suggested") return <SuggestedRow row={row} />;
  if (row.kind === "last-year") return <LastYearRowView row={row} />;
  const face = (userId: string, step: "base" | "small" = "base") => (
    <Face
      key={userId}
      size={step}
      name={nameFor(userId) ?? null}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
  if (row.kind === "group") {
    return (
      <Row
        menu={menu}
        size="base"
        lead={<TaskCircle overdue={row.overdue} />}
        title={row.title}
        meta={row.meta}
        onOpen={() => openTask(row.taskId)}
        onPressIn={() => warm({ kind: "task", id: row.taskId })}
        trailing={
          <FaceStack>
            {row.faces.map((userId) => face(userId, "small"))}
          </FaceStack>
        }
      />
    );
  }
  const lead = taskRowLead(row, onTick !== undefined);
  return (
    <Row
      menu={menu}
      size="base"
      lead={
        lead.kind === "tick" ? (
          <Tick
            task={lead.task}
            done={lead.done}
            onPress={lead.done ? onUntick : onTick!}
          />
        ) : lead.kind === "face" ? (
          face(lead.userId)
        ) : (
          <TaskCircle done={lead.done} overdue={lead.overdue} />
        )
      }
      title={row.title}
      meta={row.meta}
      onOpen={() => openTask(row.taskId)}
      onPressIn={() => warm({ kind: "task", id: row.taskId })}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the event's screen,
 * whose minutes carry the suggestion card; minutes with no event open on
 * their own screen, which carries the same card (#7809).
 */
function SuggestedRow({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "suggested" }>;
}) {
  const accent = useAccent();
  return (
    <Row
      size="base"
      lead={<Symbol name="suggested" tint={accent.text} />}
      title={row.title}
      meta={row.meta}
      onOpen={() => router.push(asRoute(minutesOpeningRoute(row.opening)))}
    />
  );
}

/**
 * The circle on one's own task as a press: Mark done on an open one, Mark
 * not done on a done one that can still be taken back.
 */
function Tick({
  task,
  done = false,
  onPress,
}: {
  task: TaskRowModel;
  done?: boolean;
  onPress: (task: TaskRowModel) => void;
}) {
  // As on web: no press while a change can't be saved (offline, or the
  // chapter's plan holds it), so a row never moves for a write that fails.
  const hold = usePaidWriteHold();
  const held = hold.hold !== null;
  return (
    <CircleButton
      label={
        done
          ? TASK_VIEW_WORDS.untick(task.title)
          : TASK_VIEW_WORDS.tick(task.title)
      }
      track={done ? "tasks-view: mark not done" : "tasks-view: mark done"}
      overdue={!done && rowIsOverdue(task)}
      done={done}
      disabled={held}
      onPress={() => onPress(task)}
    />
  );
}

type OpenTaskRow = Extract<TaskViewRow, { kind: "open" }>;

/**
 * The posting a link named (#7713): its row held, and the screen scrolled
 * to it once it is laid out.
 */
function HeldOpenRow({ row, claims }: { row: OpenTaskRow; claims: Claims }) {
  const node = useRef<View | null>(null);
  const scrollTo = useScrollToView();
  const scrolled = useRef(false);
  return (
    <View
      ref={node}
      collapsable={false}
      // Once, on its first layout, so it is measured where it sits.
      onLayout={() => {
        if (scrolled.current) return;
        scrolled.current = true;
        scrollTo(node.current);
      }}
    >
      <OpenRow row={row} claims={claims} held />
    </View>
  );
}

function OpenRow({
  row,
  claims,
  held = false,
}: {
  row: OpenTaskRow;
  claims: Claims;
  held?: boolean;
}) {
  const hold = usePaidWriteHold();
  return (
    <Row
      size="base"
      title={row.title}
      meta={row.meta}
      current={held}
      // Its own screen (#7840), where a manager hands it to someone,
      // changes who may claim it, edits it or takes it down.
      onOpen={() => router.push(asRoute(postingPath(row.openTaskId)))}
      trailing={
        row.canClaim ? (
          <Button
            size="small"
            label={TASK_VIEW_WORDS.claim}
            unmet={hold.hold}
            pending={claims.claimingId === row.openTaskId}
            onPress={() => claims.claim(row.openTaskId)}
          />
        ) : undefined
      }
    />
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  headerActions: { flexDirection: "row", alignItems: "center", gap: space[4] },
});
