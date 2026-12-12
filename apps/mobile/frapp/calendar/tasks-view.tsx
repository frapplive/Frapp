import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useClaimOpenTask, useMemberDisplayNames } from "@repo/hooks";
import {
  TASK_VIEW_SECTION_ROWS,
  TASK_VIEW_WORDS,
  type CalendarTaskViewData,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "@repo/hooks/calendar-task-view";
import { errorCopy } from "@repo/hooks/error-copy";
import { claimedTaskId, claimLost } from "@repo/hooks/open-task-lines";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { useTaskStatusMoves } from "@repo/hooks/use-task-page";
import { asRoute } from "@/lib/href";
import { eventPath, minutesPath, taskPath } from "../shell/places";
import { accent, size, space } from "../theme";
import { Button } from "../ui/button";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";

function openTask(taskId: string) {
  router.push(asRoute(taskPath(taskId)));
}

/**
 * Calendar's Tasks view on the phone (3A5, #7004; R2Tasks, R2Given), web's
 * `calendar/tasks-view.tsx` with its words in its order: whose tasks, then
 * for an officer Suggested (#7460) and Waiting on you, the sections, and Up
 * for grabs last. What
 * each scope lists is `calendarTaskView` (`@repo/hooks/calendar-task-view`).
 * A row opens the task's screen and keeps at most one action: the tick on
 * one's own task that asks for no proof, or Claim. A Suggested row opens
 * its minutes' event, where the suggestion card decides each one.
 */
export function TasksView({
  view,
  scope,
  onScope,
}: {
  view: CalendarTaskViewData;
  scope: TaskViewScope;
  onScope: (scope: TaskViewScope) => void;
}) {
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
  } else if (view.sections.length === 0) {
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
    body = view.sections.map((section) => (
      <TasksSection key={section.key} section={section} />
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

function TasksSection({ section }: { section: TaskViewSection }) {
  const [all, setAll] = useState(false);
  const many = section.rows.length > TASK_VIEW_SECTION_ROWS;
  const rows =
    many && !all ? section.rows.slice(0, TASK_VIEW_SECTION_ROWS) : section.rows;
  return (
    <View>
      <SectionHeader
        title={section.title}
        count={section.count ?? undefined}
        action={
          many ? (
            <LinkButton
              label={
                all
                  ? TASK_VIEW_WORDS.showFewer
                  : TASK_VIEW_WORDS.showAll(section.rows.length)
              }
              onPress={() => setAll(!all)}
            />
          ) : undefined
        }
      />
      <Group>
        {rows.map((row) => (
          <TaskViewRowView key={row.key} row={row} />
        ))}
      </Group>
    </View>
  );
}

function TaskViewRowView({ row }: { row: TaskViewRow }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  if (row.kind === "open") return <OpenRow row={row} />;
  if (row.kind === "suggested") return <SuggestedRow row={row} />;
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
        size="base"
        lead={<TaskCircle overdue={row.overdue} />}
        title={row.title}
        meta={row.meta}
        onOpen={() => openTask(row.taskId)}
        trailing={
          <FaceStack>{row.faces.map((userId) => face(userId, "small"))}</FaceStack>
        }
      />
    );
  }
  return (
    <Row
      size="base"
      lead={
        row.tick ? (
          <Tick task={row.tick} />
        ) : row.face ? (
          face(row.face)
        ) : (
          <TaskCircle overdue={row.overdue} />
        )
      }
      title={row.title}
      meta={row.meta}
      onOpen={() => openTask(row.taskId)}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the event's screen,
 * whose minutes carry the suggestion card; minutes whose event was deleted
 * open in the minutes editor.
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
      onOpen={() =>
        router.push(
          asRoute(row.eventId ? eventPath(row.eventId) : minutesPath(row.meetingId)),
        )
      }
    />
  );
}

/** The tick on one's own task: Mark done in one press. */
function Tick({ task }: { task: TaskRowModel }) {
  const moves = useTaskStatusMoves();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={TASK_VIEW_WORDS.tick(task.title)}
      disabled={moves.pending}
      hitSlop={space[2]}
      onPress={() =>
        void moves
          .markDone(task, { photoPaths: [] })
          .catch((error: unknown) =>
            toast({ line: `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}` }),
          )
      }
    >
      <TaskCircle overdue={task.isOverdue} />
    </Pressable>
  );
}

function OpenRow({ row }: { row: Extract<TaskViewRow, { kind: "open" }> }) {
  const claim = useClaimOpenTask();
  return (
    <Row
      size="base"
      title={row.title}
      meta={row.meta}
      trailing={
        row.canClaim ? (
          <Button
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
                  toast({
                    line: claimLost(error)
                      ? TASK_VIEW_WORDS.claimLost
                      : `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}`,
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
});
