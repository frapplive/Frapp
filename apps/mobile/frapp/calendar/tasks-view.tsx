import { router } from "expo-router";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useClaimOpenTask, useMemberDisplayNames } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  claimProblem,
  isHeldPosting,
  shownTaskViewRows,
  type CalendarTaskViewData,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "@repo/hooks/calendar-task-view";
import { failureLine } from "@repo/hooks/error-copy";
import { useKeptView } from "@repo/hooks/kept-view";
import { claimedTaskId } from "@repo/hooks/open-task-lines";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { rowIsOverdue, type TaskRowModel } from "@repo/hooks/task-page";
import { lingerInView, useTaskTicks } from "@repo/hooks/task-ticks";
import { useNudgeTasks } from "@repo/hooks/use-task-nudges";
import { nudgePeopleLine, TASK_NUDGE_WORDS } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { minutesOpeningRoute } from "../resources/open-file";
import { LastYearRowView } from "./last-year";
import { postingPath, taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { ConfirmStep } from "../tasks/task-sheets";
import { accent, size, space } from "../theme";
import { Button } from "../ui/button";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { useScrollToView } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { errorToast, tellNoticeAs, toast } from "../ui/toast";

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
    body = (
      <Skeleton label={TASK_VIEW_WORDS.loading}>
        <SkeletonRow size="large" />
        <SkeletonRow size="large" />
        <SkeletonRow size="large" />
      </Skeleton>
    );
  } else if (sections.length === 0) {
    body = (
      <EmptyLine
        line={
          scope === "chapter" && !view.canManage
            ? TASK_VIEW_WORDS.nothing.memberChapter
            : TASK_VIEW_WORDS.nothing[scope]
        }
      />
    );
  } else {
    body = sections.map((section, sectionAt) => (
      <TasksSection
        key={section.key}
        section={section}
        scope={scope}
        sectionAt={sectionAt}
        posting={posting}
        ticks={ticks}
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

/**
 * Nudge all on Whole chapter's Overdue heading (#8003), web's: a confirm
 * naming who it reaches, then one push a person. Tasks nudged today are
 * left out; once every one was, it reads All nudged and waits.
 */
function NudgeAll({ nudge }: { nudge: TaskNudgeAll }) {
  const send = useNudgeTasks();
  const hold = usePaidWriteHold();
  const held = hold.hold !== null;
  // What the confirm names is what it sends: kept as it was when it opened,
  // so a refetch meanwhile can't change the list under the press.
  const [asked, setAsked] = useState<TaskNudgeAll | null>(null);
  const none = nudge.taskIds.length === 0;
  const shown = asked ?? nudge;
  return (
    <>
      <LinkButton
        label={none ? TASK_NUDGE_WORDS.noneLeft : TASK_NUDGE_WORDS.nudgeAll}
        disabled={none || held}
        onPress={() => setAsked(nudge)}
      />
      <ConfirmStep
        open={asked !== null}
        onClose={() => setAsked(null)}
        title={TASK_NUDGE_WORDS.confirmTitle(shown.people.length)}
        line={`${nudgePeopleLine(shown.people)} · ${TASK_NUDGE_WORDS.confirmTasks(shown.taskIds.length)}`}
        commit={TASK_NUDGE_WORDS.nudge}
        pending={send.isPending}
        onConfirm={() => {
          if (!asked) return;
          send.mutate(asked.byPerson, {
            onSuccess: (done) => {
              setAsked(null);
              toast({
                line: TASK_NUDGE_WORDS.sentMany(done.people),
                track: "tasks-view: sent many",
              });
            },
            onError: (error) => {
              setAsked(null);
              errorToast({
                line: failureLine(error, TASK_NUDGE_WORDS.failed),
              });
            },
          });
        }}
      />
    </>
  );
}

function TasksSection({
  section,
  scope,
  sectionAt,
  posting,
  ticks,
}: {
  section: TaskViewSection;
  scope: TaskViewScope;
  sectionAt: number;
  posting?: string;
  ticks: Ticks;
}) {
  // A held posting past the first few opens the section whole, worked out
  // each render, so one a refetch adds later is still shown.
  const [showAll, setShowAll] = useKeptView(
    `calendar:tasks:${scope}:${section.key}`,
    false,
  );
  const shown = shownTaskViewRows(section.rows, { showAll, posting });
  const all = shown.whole;
  const many = shown.many;
  const rows = shown.rows;
  return (
    <View>
      <SectionHeader
        title={section.title}
        count={section.count ?? undefined}
        action={
          section.nudgeAll || many ? (
            <View style={styles.headerActions}>
              {section.nudgeAll ? <NudgeAll nudge={section.nudgeAll} /> : null}
              {many ? (
                <LinkButton
                  track="tasks-view: show fewer"
                  label={
                    all
                      ? TASK_VIEW_WORDS.showFewer
                      : TASK_VIEW_WORDS.showAll(section.rows.length)
                  }
                  onPress={() => setShowAll(!all)}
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
}: {
  row: TaskViewRow;
  held?: boolean;
  onTick?: (task: TaskRowModel) => void;
  onUntick: (task: TaskRowModel) => void;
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
    return held ? <HeldOpenRow row={row} /> : <OpenRow row={row} />;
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
  return (
    <Row
      menu={menu}
      size="base"
      lead={
        row.untick ? (
          <Tick task={row.untick} done onPress={onUntick} />
        ) : row.done ? (
          <TaskCircle done />
        ) : row.tick && onTick ? (
          <Tick task={row.tick} onPress={onTick} />
        ) : row.face ? (
          face(row.face)
        ) : (
          <TaskCircle overdue={row.overdue} />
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
  return (
    <Row
      size="base"
      lead={<Symbol name="ask" tint={accent.text} />}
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        done
          ? TASK_VIEW_WORDS.untick(task.title)
          : TASK_VIEW_WORDS.tick(task.title)
      }
      accessibilityState={{ disabled: held }}
      disabled={held}
      hitSlop={space[2]}
      onPress={() => onPress(task)}
    >
      <TaskCircle overdue={!done && rowIsOverdue(task)} done={done} />
    </Pressable>
  );
}

type OpenTaskRow = Extract<TaskViewRow, { kind: "open" }>;

/**
 * The posting a link named (#7713): its row held, and the screen scrolled
 * to it once it is laid out.
 */
function HeldOpenRow({ row }: { row: OpenTaskRow }) {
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
      <OpenRow row={row} held />
    </View>
  );
}

function OpenRow({ row, held = false }: { row: OpenTaskRow; held?: boolean }) {
  const claim = useClaimOpenTask();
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
            pending={claim.isPending}
            onPress={() =>
              claim.mutate(row.openTaskId, {
                onSuccess: (data) => {
                  toast({ line: TASK_VIEW_WORDS.claimed });
                  const id = claimedTaskId(data);
                  if (id) openTask(id);
                },
                onError: (error) =>
                  errorToast({
                    line: claimProblem(error),
                    track: "tasks-view: claim problem",
                  }),
              })
            }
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
