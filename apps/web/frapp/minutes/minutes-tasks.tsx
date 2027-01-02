"use client";

import { useState } from "react";
import type {
  MinutesTaskRow,
  MinutesTasksFilter,
  PostedMinutes,
} from "@repo/hooks/event-minutes";
import {
  minutesTasksView,
  useMinutesItemTask,
  useYoursBoxes,
} from "@repo/hooks/minutes-page";
import { TickBox } from "@repo/ui/web/box";
import { PressedTask, TaskStack, WrittenTask } from "@repo/ui/web/task-card";
import {
  MINUTES_PAGE_COPY,
  MINUTES_TASKS_SHOWN,
  eventWebHref,
  type ActionItemWho,
  toastLine,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { ActionItemWhoChip } from "../events/action-item-who";
import { taskPagePath } from "../tasks/task-paths";
import { IconButton } from "@repo/ui/web/icon-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonTasks } from "@repo/ui/web/skeleton";
import { errorToast, tellNoticeAs, toast } from "@repo/ui/web/toast";
import { ViewWord } from "@repo/ui/web/view-word";
import { CutSection } from "./cut-section";
import { memberFace } from "@repo/hooks/member-face";
import { useMemberDisplayNames } from "@repo/hooks";
import { Face } from "@repo/ui/web/face";

const copy = MINUTES_PAGE_COPY.tasks;
const notify = tellNoticeAs("minutes-tasks: line");

/**
 * Every task a meeting made, on a page of its own: Open with how many are
 * overdue, Done, then what never became a task. Whose tasks is the word in
 * the list's heading, All or Mine (Paul, 2026-12-01: no switcher over a
 * list). Until the marks are read none of it shows: any item may already be a
 * task. The phone's `MinutesTasks`
 * (`apps/mobile/frapp/minutes/minutes-tasks.tsx`).
 */
export function MinutesTasks({
  meetingId,
  tasks,
  onMakeTask,
}: {
  meetingId: string;
  tasks: PostedMinutes["tasks"];
  /** Make a task (#6062): the page opens the form on the item. */
  onMakeTask: (row: MinutesTaskRow) => void;
}) {
  if (tasks.status === "loading") {
    return (
      <Skeleton label={copy.loading}>
        <SkeletonTasks />
      </Skeleton>
    );
  }
  if (tasks.status === "error") {
    return (
      <ErrorCard
        title={copy.cantLoad}
        error={tasks.error}
        retrying={tasks.retrying}
        onRetry={tasks.retry}
      />
    );
  }
  return <Tasks meetingId={meetingId} tasks={tasks} onMakeTask={onMakeTask} />;
}

function Tasks({
  meetingId,
  tasks,
  onMakeTask,
}: {
  meetingId: string;
  tasks: Extract<PostedMinutes["tasks"], { status: "ready" }>;
  onMakeTask: (row: MinutesTaskRow) => void;
}) {
  const [filter, setFilter] = useState<MinutesTasksFilter>("all");
  const { hold } = usePaidWriteHold();
  const boxOf = useYoursBoxes(tasks.open, notify, hold !== null);
  const { sections, options } = minutesTasksView(tasks, filter);
  return (
    <>
      {tasks.total === 0 ? <EmptyLine line={copy.none} /> : null}
      {sections.map(({ key, title, count, rows, filterable }) =>
        rows.length > 0 || filterable ? (
          <CutSection
            key={`${key}-${filter}`}
            title={title}
            count={count}
            action={
              filterable ? (
                <ViewWord
                  label={copy.whose}
                  views={options}
                  value={filter}
                  onChange={setFilter}
                />
              ) : undefined
            }
            rows={rows}
            shown={MINUTES_TASKS_SHOWN}
          >
            {(shown) => (
              <TaskStack>
                {shown.map((row) =>
                  row.makeable ? (
                    <MakeableTask
                      key={row.index}
                      meetingId={meetingId}
                      row={row}
                      onMakeTask={() => onMakeTask(row)}
                    />
                  ) : (
                    <MadeTask
                      key={row.index}
                      row={row}
                      box={row.mine && row.status ? boxOf(row) : null}
                    />
                  ),
                )}
              </TaskStack>
            )}
          </CutSection>
        ) : null,
      )}
    </>
  );
}

/**
 * One the meeting asked for: the reader's own has its box, anyone else's
 * their face, and one that became an event the calendar's mark (#8159). It
 * opens its task when the marks give the reader its id: one with
 * `tasks:manage`, or the member it went to (#6062).
 */
function MadeTask({
  row: { title, meta, status, faces, event, taskId },
  box,
}: {
  row: MinutesTaskRow;
  box: ReturnType<ReturnType<typeof useYoursBoxes>> | null;
}) {
  const names = useMemberDisplayNames();
  const who = faces[0];
  return (
    <PressedTask
      track="minutes-tasks: open"
      title={title}
      line={meta}
      late={status === "overdue"}
      box={event ? null : (box ?? (status === null ? "free" : null))}
      icon={event ? "calendar" : who ? undefined : "people"}
      {...(!event && who
        ? { lead: <Face size="medium" {...memberFace(names, who)} /> }
        : {})}
      href={
        event
          ? eventWebHref(event.id)
          : taskId
            ? taskPagePath(taskId)
            : undefined
      }
      // Beside the minutes, an event from an event's own minutes too.
      at="side"
    />
  );
}

/**
 * One nobody has been given, for a reader who may give tasks (#6062):
 * Assign, a people pill whose picks make the task theirs once the finder
 * closes, and Make a task, New task's own form opened on the item. The card
 * turns into an Open task.
 */
function MakeableTask({
  meetingId,
  row,
  onMakeTask,
}: {
  meetingId: string;
  row: MinutesTaskRow;
  onMakeTask: () => void;
}) {
  const make = useMinutesItemTask(meetingId);
  const [who, setWho] = useState<ActionItemWho>({ kind: "nobody" });
  const send = async () => {
    const outcome = await make.assign(row, who);
    if (!outcome) return;
    const track = "minutes-tasks: outcome line";
    if (!outcome.ok) {
      // A refusal keeps the picks, so trying again needs no picking again.
      errorToast({ line: toastLine(outcome.line, outcome.detail), track });
      return;
    }
    setWho({ kind: "nobody" });
    toast({ line: outcome.line, track });
  };
  return (
    <WrittenTask
      lead={<TickBox state="free" />}
      title={row.title}
      line={row.meta}
      menu={
        <IconButton
          symbol="task"
          track="minutes-tasks: make task of"
          size="small"
          label={copy.makeTaskOf(row.title)}
          word={copy.makeTask}
          onClick={onMakeTask}
        />
      }
    >
      <ActionItemWhoChip
        size="small"
        label={copy.assignLabel(row.title)}
        placeholder={copy.assign}
        offerInvited={false}
        who={who}
        onChange={setWho}
        onDone={() => void send()}
        // Escape or a click away is a change of mind: nothing is made.
        onDismiss={() => setWho({ kind: "nobody" })}
      />
    </WrittenTask>
  );
}
