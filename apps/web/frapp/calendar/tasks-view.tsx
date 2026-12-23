"use client";

import { useEffect, useRef } from "react";
import { minutesOpeningWebHref, useMemberDisplayNames } from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  isHeldPosting,
  type CalendarTaskViewData,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "@repo/hooks/calendar-task-view";
import { rowIsOverdue, type TaskRowModel } from "@repo/hooks/task-page";
import { lingerInView, useTaskTicks } from "@repo/hooks/task-ticks";
import {
  taskRowLead,
  tasksViewNothing,
  useNudgeAll,
  useTaskRowClaim,
  useTasksViewSection,
} from "@repo/hooks/use-tasks-view";
import { useRouter } from "next/navigation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { LastYearRowView } from "./last-year";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { TaskMenuHost, useTaskRowMenu } from "../tasks/task-menu";
import {
  usePostingPanelHref,
  useTaskPanel,
  useTaskPanelHref,
} from "./calendar-panel";
import { taskPagePath } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { TaskCircle } from "../ui/day-list";
import { Face, FaceStack } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { HoverWord } from "../ui/hover-word";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { scrollWithin } from "../ui/scroll-within";
import { Choice } from "../ui/segments";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { S } from "../ui/symbol";
import { dismissToast, errorToast, tellNoticeAs, toast } from "../ui/toast";

const TOASTS = { toast, errorToast, dismissToast };
const TELL_TICKED = tellNoticeAs("tasks-view: tick");

/**
 * Calendar's Tasks view (3A5, #7004; R2Tasks, R2Given): whose tasks in
 * the chip row, then, for an officer, Suggested (#7460) and Waiting on you,
 * the sections, and Up for grabs last. What each scope lists is `calendarTaskView`
 * (`@repo/hooks/calendar-task-view`), which the phone's view reads too. A
 * row opens the task's page; it keeps at most one action, the tick on one's
 * own task or Claim. A Suggested row opens its minutes' event page, where
 * the suggestion card decides each one; This time last year's rows open
 * the form filled in from each, their ⋯ dismissing it (#7811).
 *
 * The tick saves at once with Undo, and the row stays, ticked, for a
 * moment before it leaves (`useTaskTicks`, Paul 2026-12-15); a done row's
 * ticked circle takes it back.
 *
 * `posting` (`?posting=<id>`, #7713) is a posting up for grabs to hold: its
 * row is drawn on the held grey and named current, its section opens whole,
 * and the list scrolls it into view once. `openPosting` is the posting open
 * beside the list now (#7840), its row held grey too.
 */
export function TasksView({
  view,
  scope,
  onScope,
  posting,
  openPosting,
}: {
  view: CalendarTaskViewData;
  scope: TaskViewScope;
  onScope: (scope: TaskViewScope) => void;
  posting?: string;
  openPosting?: string;
}) {
  const ticks = useTaskTicks(TELL_TICKED);
  const sections = lingerInView(view.sections, ticks.lingering);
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
  } else if (sections.length === 0) {
    body = <EmptyLine>{tasksViewNothing(scope, view)}</EmptyLine>;
  } else {
    body = sections.map((section, sectionAt) => (
      <TasksSection
        key={section.key}
        section={section}
        scope={scope}
        sectionAt={sectionAt}
        posting={posting}
        openPosting={openPosting}
        ticks={ticks}
      />
    ));
  }
  return (
    <TaskMenuHost>
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2.5">
        <Choice
          label={TASK_VIEW_WORDS.scope}
          options={view.scopes}
          value={scope}
          onChange={onScope}
        />
      </div>
      {body}
    </TaskMenuHost>
  );
}

/**
 * One section: its title and count, a few rows, and Show all past them. A
 * held posting past the first few opens the section whole, and the list
 * scrolls to it once it is drawn (`scrollWithin`, so only the pane's list
 * moves).
 */
type Ticks = ReturnType<typeof useTaskTicks>;

function TasksSection({
  section,
  scope,
  sectionAt,
  posting,
  openPosting,
  ticks,
}: {
  section: TaskViewSection;
  scope: TaskViewScope;
  sectionAt: number;
  posting?: string;
  openPosting?: string;
  ticks: Ticks;
}) {
  const { rows, holds, more } = useTasksViewSection(section, scope, posting);
  const box = useRef<HTMLElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!holds || scrolled.current) return;
    const row = box.current?.querySelector('[aria-current="true"]');
    // Not drawn yet: try again on the next render that holds it.
    if (!row) return;
    scrolled.current = true;
    scrollWithin(row, { block: "center" });
  });
  return (
    <section ref={box} className="fr:flex fr:flex-col fr:gap-2">
      <SectionHeader
        title={section.title}
        count={section.count}
        action={
          section.nudgeAll || more ? (
            <>
              {section.nudgeAll ? <NudgeAll nudge={section.nudgeAll} /> : null}
              {more ? (
                <LinkButton
                  track="tasks-view: show fewer"
                  onClick={more.toggle}
                >
                  {more.label}
                </LinkButton>
              ) : null}
            </>
          ) : undefined
        }
      />
      <Group>
        {rows.map((row, index) => (
          <TaskViewRowView
            key={row.key}
            row={row}
            held={
              isHeldPosting(row, posting) ||
              (openPosting !== undefined && isHeldPosting(row, openPosting))
            }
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
    </section>
  );
}

/** Nudge all on Whole chapter's Overdue heading (`useNudgeAll`). */
function NudgeAll({ nudge }: { nudge: TaskNudgeAll }) {
  const hold = usePaidWriteHold();
  const all = useNudgeAll(nudge, { held: hold.hold !== null, toasts: TOASTS });
  return (
    <>
      <LinkButton
        track={all.label}
        disabled={all.disabled}
        className="fr:disabled:cursor-default fr:disabled:text-text-muted fr:disabled:no-underline"
        onClick={all.ask}
      >
        {all.label}
      </LinkButton>
      <ConfirmDialog
        open={all.asking}
        onOpenChange={(open) => {
          if (!open) all.cancel();
        }}
        {...all.confirm}
      />
    </>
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
  // The task open beside the list is held grey (#8003).
  const openTaskId = useTaskPanel();
  const hrefOf = useTaskPanelHref();
  const menu = useTaskRowMenu({
    taskId:
      row.kind === "task" || row.kind === "group" ? row.taskId : undefined,
    title: row.kind === "task" || row.kind === "group" ? row.title : "",
    group: row.kind === "group",
    onMarkDone: row.kind === "task" && row.tick ? onTick : undefined,
  });
  if (row.kind === "open") return <OpenRow row={row} held={held} />;
  if (row.kind === "suggested") return <SuggestedRow row={row} />;
  if (row.kind === "last-year") return <LastYearRowView row={row} />;
  const face = (userId: string, size: "base" | "small" = "base") => (
    <Face
      key={userId}
      size={size}
      name={nameFor(userId) ?? null}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
  // Right click is the task's menu (#8003); a group's acts on every copy.
  if (row.kind === "group") {
    return (
      <Row
        lead={<TaskCircle overdue={row.overdue} />}
        title={row.title}
        meta={row.meta}
        href={hrefOf(row.taskId)}
        current={row.taskId === openTaskId}
        trailing={
          <FaceStack>
            {row.faces.map((userId) => face(userId, "small"))}
          </FaceStack>
        }
        {...menu}
      />
    );
  }
  const lead = taskRowLead(row, onTick !== undefined);
  return (
    <Row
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
      href={hrefOf(row.taskId)}
      current={row.taskId === openTaskId}
      {...menu}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the event's page, whose
 * minutes carry the suggestion card. Minutes with no event open on their
 * own page (`/events?meeting=<id>`, #7809), which carries the same card.
 */
function SuggestedRow({
  row,
}: {
  row: Extract<TaskViewRow, { kind: "suggested" }>;
}) {
  return (
    <Row
      lead={
        <S.ask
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

/**
 * The circle on one's own task as a press (R2Schedule's circle): Mark done
 * on an open one, Mark not done on a done one that can still be taken back.
 * Its hover word says which.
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
  const hold = usePaidWriteHold();
  return (
    <HoverWord
      word={done ? TASK_VIEW_WORDS.untickWord : TASK_VIEW_WORDS.tickWord}
    >
      <button
        type="button"
        aria-label={
          done
            ? TASK_VIEW_WORDS.untick(task.title)
            : TASK_VIEW_WORDS.tick(task.title)
        }
        disabled={hold.hold !== null}
        className={TICK_CLASS}
        onClick={() => onPress(task)}
      >
        <TaskCircle overdue={!done && rowIsOverdue(task)} done={done} />
      </button>
    </HoverWord>
  );
}

/**
 * Up for grabs: what it is, and Claim for whoever may take it. The row
 * opens the posting beside the list (#7840), where a manager hands it to
 * someone, changes who may claim it, edits it or takes it down. `held` is
 * the posting open there, or the one a link named (#7713), on the held grey
 * and named current.
 */
function OpenRow({
  row,
  held,
}: {
  row: Extract<TaskViewRow, { kind: "open" }>;
  held: boolean;
}) {
  const router = useRouter();
  const { claim, claiming } = useTaskRowClaim({
    toasts: TOASTS,
    openTask: (id) => router.push(taskPagePath(id)),
  });
  const hold = usePaidWriteHold();
  const hrefOf = usePostingPanelHref();
  return (
    <Row
      title={row.title}
      meta={row.meta}
      href={hrefOf(row.openTaskId)}
      current={held}
      trailing={
        row.canClaim ? (
          <Button
            size="small"
            unmet={hold.hold}
            pending={claiming}
            onClick={() => claim(row.openTaskId)}
          >
            {TASK_VIEW_WORDS.claim}
          </Button>
        ) : undefined
      }
    />
  );
}
