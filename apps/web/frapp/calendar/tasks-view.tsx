"use client";

import { useEffect, useRef, useState } from "react";
import { Sparkle } from "lucide-react";
import {
  minutesOpeningWebHref,
  useClaimOpenTask,
  useMemberDisplayNames,
} from "@repo/hooks";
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
import { scrollWithin } from "../ui/scroll-within";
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
 *
 * `posting` (`?posting=<id>`, #7713) is a posting up for grabs to hold: its
 * row is drawn on the held grey and named current, its section opens whole,
 * and the list scrolls it into view once.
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
      <TasksSection key={section.key} section={section} posting={posting} />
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

/** Whether a row is the posting the address holds. */
function heldPosting(row: TaskViewRow, posting: string | undefined): boolean {
  return (
    posting !== undefined && row.kind === "open" && row.openTaskId === posting
  );
}

/**
 * One section: its title and count, a few rows, and Show all past them. A
 * held posting past the first few opens the section whole, and the list
 * scrolls to it once (`scrollWithin`, so only the pane's list moves).
 */
function TasksSection({
  section,
  posting,
}: {
  section: TaskViewSection;
  posting?: string;
}) {
  const heldAt = section.rows.findIndex((row) => heldPosting(row, posting));
  const [all, setAll] = useState(heldAt >= TASK_VIEW_SECTION_ROWS);
  const box = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  const holds = heldAt !== -1;
  useEffect(() => {
    if (!holds || scrolled.current) return;
    scrolled.current = true;
    scrollWithin(box.current?.querySelector('[aria-current="true"]'), {
      block: "center",
    });
  }, [holds]);
  const many = section.rows.length > TASK_VIEW_SECTION_ROWS;
  const rows =
    many && !all ? section.rows.slice(0, TASK_VIEW_SECTION_ROWS) : section.rows;
  return (
    <section ref={box} className="fr:flex fr:flex-col fr:gap-2">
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
          <TaskViewRowView
            key={row.key}
            row={row}
            held={heldPosting(row, posting)}
          />
        ))}
      </Group>
    </section>
  );
}

function TaskViewRowView({
  row,
  held = false,
}: {
  row: TaskViewRow;
  held?: boolean;
}) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  if (row.kind === "open") return <OpenRow row={row} held={held} />;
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
          <FaceStack>
            {row.faces.map((userId) => face(userId, "small"))}
          </FaceStack>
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
      href={minutesOpeningWebHref(row.opening)}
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

/**
 * Up for grabs: what it is, and Claim for whoever may take it. `held` is the
 * posting a link named (#7713), on the held grey and named current.
 */
function OpenRow({
  row,
  held,
}: {
  row: Extract<TaskViewRow, { kind: "open" }>;
  held: boolean;
}) {
  const router = useRouter();
  const claim = useClaimOpenTask();
  const hold = usePaidWriteHold();
  return (
    <Row
      title={row.title}
      meta={row.meta}
      current={held}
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
