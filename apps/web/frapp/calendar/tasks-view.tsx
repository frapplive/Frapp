"use client";

import { useEffect, useRef, type ReactNode } from "react";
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
import type { TaskRowModel } from "@repo/hooks/task-page";
import { lingerInView, useTaskTicks } from "@repo/hooks/task-ticks";
import {
  taskColumns,
  taskLeadBox,
  taskRowLead,
  tasksEmptyPlace,
  useNudgeAll,
  useTaskRowClaim,
  useTasksViewSection,
  type PlacedSection,
} from "@repo/hooks/use-tasks-view";
import { size, space } from "@repo/theme/tokens";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { TasksBars } from "./calendar-bars";
import { LastYearCard } from "./last-year";
import { WaitingCard } from "./waiting-card";
import { useMeetingOpen } from "../events/open-meeting";
import { ConfirmDialog } from "../tasks/task-dialogs";
import { useTaskRowMenu } from "../tasks/task-menu";
import { useOpenId } from "../shell/use-address";
import { calendarPostingPath, taskPagePath } from "../tasks/task-paths";
import { useRouter } from "@repo/ui/web/page-move";
import { cn } from "../ui/cn";
import { useElementWidth } from "../ui/element-width";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { LinkButton } from "@repo/ui/web/link-button";
import { scrollWithin } from "@repo/ui/web/scroll-within";
import { ErrorCard } from "@repo/ui/web/error-card";
import {
  dismissToast,
  errorToast,
  tellNoticeAs,
  toast,
} from "@repo/ui/web/toast";
import { PressedTask, TaskStack } from "@repo/ui/web/task-card";
import { memberFace } from "@repo/hooks/member-face";
import { DayHeading } from "@repo/ui/web/day-section";

const TOASTS = { toast, errorToast, dismissToast };
const TELL_TICKED = tellNoticeAs("tasks-view: tick");

/** What waits and what is yours, beside what anyone may take, from here. */
const BESIDE_WIDTH = size.listPane * 2 + space[8];

/**
 * What the Tasks page lists (#7004, #9143): every task a card, under what it
 * waits for, and beside those what nobody has to do yet. What each scope
 * lists is `calendarTaskView` (`@repo/hooks/calendar-task-view`) and which
 * column a section stands in is `taskColumns`, both the phone's too.
 * Everything opens its own page and keeps at most one other press: the tick on
 * one's own task, or Claim. A Suggested one opens its minutes, where the
 * suggestion card decides each; a This time last year one opens the
 * form filled in from it, its "..." dismissing it (#7811).
 *
 * The tick saves at once with Undo, and the card stays, ticked, for a moment
 * before it leaves (`useTaskTicks`, Paul 2026-12-15); a done one's box takes
 * it back.
 *
 * `posting` (`?posting=<id>`, #7713) is one up for grabs to hold: its card
 * has a ring round it and is named current, its section opens whole, and the
 * page scrolls to it once. `openPosting` is the one open beside the list now
 * (#7840), ringed too.
 */
export function TasksView({
  view,
  scope,
  onNew,
  unmet,
  posting,
  openPosting,
}: {
  view: CalendarTaskViewData;
  scope: TaskViewScope;
  /** New task, for someone who may give one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  posting?: string;
  openPosting?: string;
}) {
  const ticks = useTaskTicks(TELL_TICKED);
  const router = useRouter();
  const claims = useTaskRowClaim({
    toasts: TOASTS,
    openTask: (id) => router.push(taskPagePath(id)),
  });
  const sections = lingerInView(view.sections, ticks.lingering);
  if (view.failed) {
    return (
      <ErrorCard
        title={TASK_VIEW_WORDS.cantLoad}
        retrying={view.retrying}
        onRetry={view.retry}
      />
    );
  }
  if (view.loading) return <TasksBars />;
  if (sections.length === 0) {
    return (
      <EmptyPlace
        place={tasksEmptyPlace(scope, view)}
        onAdd={onNew}
        unmet={unmet}
      />
    );
  }
  return (
    <Columns
      sections={sections}
      scope={scope}
      ticks={ticks}
      claims={claims}
      posting={posting}
      openPosting={openPosting}
    />
  );
}

const COLUMN_CLASS = "fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-8";

type Shared = {
  scope: TaskViewScope;
  ticks: ReturnType<typeof useTaskTicks>;
  claims: ReturnType<typeof useTaskRowClaim>;
  posting?: string;
  openPosting?: string;
};

/** In two columns where there is room, else what is aside after the rest. */
function Columns({
  sections,
  ...shared
}: Shared & { sections: readonly TaskViewSection[] }) {
  const { ref, width } = useElementWidth<HTMLDivElement>();
  const { main, aside } = taskColumns(sections);
  const beside = aside.length > 0 && (width === null || width >= BESIDE_WIDTH);
  const draw = (column: readonly PlacedSection[]) => (
    <div className={beside ? COLUMN_CLASS : "fr:contents"}>
      {column.map((placed) => (
        <Tasks key={placed.section.key} {...shared} {...placed} />
      ))}
    </div>
  );
  return (
    <div
      ref={ref}
      className={cn(
        "fr:flex fr:gap-8",
        beside ? "fr:items-start" : "fr:flex-col",
      )}
    >
      {draw(main)}
      {draw(aside)}
    </div>
  );
}

type More = ReturnType<typeof useTasksViewSection>["more"];

/** A section's name and count over what is in it, and Show all past a few. */
function Section({
  section,
  more,
  children,
}: {
  section: TaskViewSection;
  more: More;
  children: ReactNode;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      <DayHeading
        heading={section.title}
        after={section.count}
        action={
          section.nudgeAll || more ? (
            <span className="fr:flex fr:gap-4">
              {section.nudgeAll ? <NudgeAll nudge={section.nudgeAll} /> : null}
              {more ? (
                <LinkButton
                  label={more.label}
                  track="tasks-view: show fewer"
                  onClick={more.toggle}
                />
              ) : null}
            </span>
          ) : undefined
        }
      />
      {children}
    </section>
  );
}

/** A section's cards. */
function Tasks({
  section,
  at,
  scope,
  ticks,
  claims,
  posting,
  openPosting,
}: Shared & PlacedSection) {
  const { rows, holds, more } = useTasksViewSection(section, scope, posting);
  const box = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!holds || scrolled.current) return;
    const held = box.current?.querySelector('[aria-current="true"]');
    // Not drawn yet: try again on the next render that holds it.
    if (!held) return;
    scrolled.current = true;
    scrollWithin(held, { block: "center" });
  });
  return (
    <div ref={box}>
      <Section section={section} more={more}>
        <TaskStack>
          {rows.map((row, index) => {
            switch (row.kind) {
              case "open":
                return (
                  <OpenCard
                    key={row.key}
                    row={row}
                    claims={claims}
                    current={
                      isHeldPosting(row, posting) ||
                      isHeldPosting(row, openPosting)
                    }
                  />
                );
              case "suggested":
                return <SuggestedCard key={row.key} row={row} />;
              case "last-year":
                return <LastYearCard key={row.key} row={row} />;
              case "group":
                return <GroupCard key={row.key} row={row} />;
              case "task":
                return section.key === "waiting" ? (
                  <WaitingCard
                    key={row.key}
                    waiting={{
                      taskId: row.taskId,
                      title: row.title,
                      line: row.meta,
                      from: row.face,
                    }}
                  />
                ) : (
                  <PersonCard
                    key={row.key}
                    row={row}
                    onTick={(task) =>
                      void ticks.tick(task, {
                        row,
                        section,
                        sectionAt: at,
                        index,
                      })
                    }
                    onUntick={(task) => ticks.untickRow(row.key, task)}
                  />
                );
            }
          })}
        </TaskStack>
      </Section>
    </div>
  );
}

type RowOf<Kind extends TaskViewRow["kind"]> = Extract<
  TaskViewRow,
  { kind: Kind }
>;

/**
 * One up for grabs. It opens beside the list (#7840), where a manager hands
 * it to someone, changes who may claim it, edits it or takes it down; its
 * button claims it, for whoever may.
 */
function OpenCard({
  row,
  claims,
  current,
}: {
  row: RowOf<"open">;
  claims: Shared["claims"];
  /** Open beside the list, or the one a link named (#7713). */
  current: boolean;
}) {
  const { hold } = usePaidWriteHold();
  return (
    <PressedTask
      track="Tasks up for grabs"
      title={row.title}
      line={row.meta}
      box="free"
      href={calendarPostingPath(row.openTaskId)}
      current={current}
      take={
        row.canClaim
          ? {
              word: TASK_VIEW_WORDS.claim,
              label: TASK_VIEW_WORDS.claimIt(row.title),
              track: "Claim",
              unmet: hold,
              pending: claims.claimingId === row.openTaskId,
              onPress: () => claims.claim(row.openTaskId),
            }
          : null
      }
    />
  );
}

/** Nudge all on the Overdue heading under All (`useNudgeAll`). */
function NudgeAll({ nudge }: { nudge: TaskNudgeAll }) {
  const hold = usePaidWriteHold();
  const all = useNudgeAll(nudge, { held: hold.hold !== null, toasts: TOASTS });
  return (
    <>
      <LinkButton
        label={all.label}
        track={all.label}
        disabled={all.disabled}
        onClick={all.ask}
      />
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

/** Whether the task's page is the one open, on anyone's copy of it. */
function useIsOpen({ copies }: { copies: readonly string[] }): boolean {
  const openId = useOpenId("task");
  return openId !== null && copies.includes(openId);
}

/** A task given to many people: a right click acts on every copy (#8003). */
function GroupCard({ row }: { row: RowOf<"group"> }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  return (
    <PressedTask
      track="Tasks group task"
      icon={"people"}
      title={row.title}
      line={row.meta}
      late={row.overdue}
      href={taskPagePath(row.taskId)}
      current={useIsOpen(row)}
      end={
        <FaceStack>
          {row.faces.map((userId) => (
            <Face
              key={userId}
              size="small"
              name={nameFor(userId) ?? null}
              src={avatarFor(userId)}
              tint={avatarTintFor(userId)}
            />
          ))}
        </FaceStack>
      }
      {...useTaskRowMenu({ taskId: row.taskId, title: row.title, group: true })}
    />
  );
}

/**
 * One's own task, or somebody's: a right click is its menu (#8003), and the
 * box on one's own marks it done, or a done one not done. One that asks for
 * proof has a box with no press of its own: the card opens it.
 */
function PersonCard({
  row,
  onTick,
  onUntick,
}: {
  row: RowOf<"task">;
  onTick: (task: TaskRowModel) => void;
  onUntick: (task: TaskRowModel) => void;
}) {
  const names = useMemberDisplayNames();
  // No press while a change can't be saved (offline, or the chapter's plan
  // holds it), so a card never moves for a write that fails.
  const held = usePaidWriteHold().hold !== null;
  const lead = taskRowLead(row, true);
  return (
    <PressedTask
      track={lead.kind === "face" ? "Tasks person task" : "Tasks own task"}
      box={taskLeadBox(lead, { held, onTick, onUntick })}
      lead={
        lead.kind === "face" ? (
          <Face size="medium" {...memberFace(names, lead.userId)} />
        ) : undefined
      }
      title={row.title}
      line={row.meta}
      late={row.overdue}
      href={taskPagePath(row.taskId)}
      current={useIsOpen(row)}
      {...useTaskRowMenu({
        taskId: row.taskId,
        title: row.title,
        onMarkDone: row.tick ? onTick : undefined,
      })}
    />
  );
}

/**
 * Minutes whose suggested tasks wait (#7460): opens the minutes, which carry
 * the suggestion card.
 */
function SuggestedCard({ row }: { row: RowOf<"suggested"> }) {
  const { opening } = row;
  return (
    <PressedTask
      track="Tasks suggested"
      icon={"suggested"}
      title={row.title}
      line={row.meta}
      href={minutesOpeningWebHref(opening)}
      current={useMeetingOpen(
        opening.kind === "event" ? opening.eventId : null,
        opening.meetingId,
      )}
    />
  );
}
