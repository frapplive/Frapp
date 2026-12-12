"use client";

import { useState } from "react";
import { Sparkle } from "lucide-react";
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
import { eventWebHref, minutesWebHref } from "@repo/validation";
import { useRouter } from "next/navigation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { taskPagePath } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";

/**
 * Calendar's Tasks view (3A5, #7004; R2Tasks, R2Given): whose tasks in
 * the chip row, then, for an officer, Suggested (#7460) and Waiting on you,
 * the sections, and Up for grabs last. What each scope lists is `calendarTaskView`
 * (`@repo/hooks/calendar-task-view`), which the phone's view reads too. A
 * row opens the task's page; it keeps at most one action, the tick on one's
 * own task or Claim. A Suggested row opens its minutes' event page, where
 * the suggestion card decides each one.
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
      <ErrorCard
        title={TASK_VIEW_WORDS.cantLoad}
        retrying={view.retrying}
        onRetry={view.retry}
      />
    );
  } else if (view.loading) {
    body = (
      <Skeleton label={TASK_VIEW_WORDS.loading}>
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </Skeleton>
    );
  } else if (view.sections.length === 0) {
    body = (
      <EmptyLine>
        {scope === "chapter" && !view.canManage
          ? TASK_VIEW_WORDS.nothing.memberChapter
          : TASK_VIEW_WORDS.nothing[scope]}
      </EmptyLine>
    );
  } else {
    body = view.sections.map((section) => (
      <TasksSection key={section.key} section={section} />
    ));
  }
  return (
    <>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2.5">
        <Choice
          label={TASK_VIEW_WORDS.scope}
          options={view.scopes}
          value={scope}
          onChange={onScope}
        />
      </div>
      {body}
    </>
  );
}

/** One section: its title and count, a few rows, and Show all past them. */
function TasksSection({ section }: { section: TaskViewSection }) {
  const [all, setAll] = useState(false);
  const many = section.rows.length > TASK_VIEW_SECTION_ROWS;
  const rows =
    many && !all ? section.rows.slice(0, TASK_VIEW_SECTION_ROWS) : section.rows;
  return (
    <section className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={section.title}
        count={section.count}
        action={
          many ? (
            <LinkButton onClick={() => setAll(!all)}>
              {all
                ? TASK_VIEW_WORDS.showFewer
                : TASK_VIEW_WORDS.showAll(section.rows.length)}
            </LinkButton>
          ) : undefined
        }
      />
      <Group>
        {rows.map((row) => (
          <TaskViewRowView key={row.key} row={row} />
        ))}
      </Group>
    </section>
  );
}

function TaskViewRowView({ row }: { row: TaskViewRow }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  if (row.kind === "open") return <OpenRow row={row} />;
  if (row.kind === "suggested") return <SuggestedRow row={row} />;
  const face = (userId: string, size: "base" | "small" = "base") => (
    <Face
      key={userId}
      size={size}
      name={nameFor(userId) ?? null}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
  if (row.kind === "group") {
    return (
      <Row
        lead={<TaskCircle overdue={row.overdue} />}
        title={row.title}
        meta={row.meta}
        href={taskPagePath(row.taskId)}
        trailing={
          <FaceStack>{row.faces.map((userId) => face(userId, "small"))}</FaceStack>
        }
      />
    );
  }
  return (
    <Row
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
      href={taskPagePath(row.taskId)}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the event's page, whose
 * minutes carry the suggestion card. Minutes whose event was deleted open
 * at their own address, `/meetings/<id>`, which the new look can't place
 * yet and serves from today's minutes page, whose list decides them.
 */
function SuggestedRow({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "suggested" }>;
}) {
  return (
    <Row
      lead={
        <Sparkle
          aria-hidden="true"
          className="fr:size-icon fr:shrink-0 fr:text-accent-text"
        />
      }
      title={row.title}
      meta={row.meta}
      href={
        row.eventId ? eventWebHref(row.eventId) : minutesWebHref(row.meetingId)
      }
    />
  );
}

// Raised over the row's stretched target (`Row`), so the press is the
// tick's and not the row's.
const TICK_CLASS = cn(
  "fr:relative fr:z-sticky fr:grid fr:cursor-pointer fr:place-items-center fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
  FOCUS_CLASS,
);

/** The tick on one's own task: Mark done, in one press (R2Schedule's circle). */
function Tick({ task }: { task: TaskRowModel }) {
  const moves = useTaskStatusMoves();
  const hold = usePaidWriteHold();
  return (
    <button
      type="button"
      aria-label={TASK_VIEW_WORDS.tick(task.title)}
      disabled={moves.pending || hold.hold !== null}
      className={TICK_CLASS}
      onClick={() =>
        void moves
          .markDone(task, { photoPaths: [] })
          .catch((error: unknown) =>
            toast({ line: `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}` }),
          )
      }
    >
      <TaskCircle overdue={task.isOverdue} />
    </button>
  );
}

/** Up for grabs: what it is, and Claim for whoever may take it. */
function OpenRow({ row }: { row: Extract<TaskViewRow, { kind: "open" }> }) {
  const router = useRouter();
  const claim = useClaimOpenTask();
  const hold = usePaidWriteHold();
  return (
    <Row
      title={row.title}
      meta={row.meta}
      trailing={
        row.canClaim ? (
          <Button
            size="small"
            unmet={hold.hold}
            pending={claim.isPending}
            onClick={() =>
              claim.mutate(row.openTaskId, {
                onSuccess: (data) => {
                  toast({ line: TASK_VIEW_WORDS.claimed });
                  const id = claimedTaskId(data);
                  if (id) router.push(taskPagePath(id));
                },
                onError: (error) =>
                  toast({
                    line: claimLost(error)
                      ? TASK_VIEW_WORDS.claimLost
                      : `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}`,
                  }),
              })
            }
          >
            {TASK_VIEW_WORDS.claim}
          </Button>
        ) : undefined
      }
    />
  );
}
