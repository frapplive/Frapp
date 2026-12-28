import { useState } from "react";
import { useRouter } from "expo-router";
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
import {
  MINUTES_PAGE_COPY,
  MINUTES_TASKS_SHOWN,
  type ActionItemWho,
  toastLine,
} from "@repo/validation";
import { PressedTask, TaskStack, WrittenTask } from "@repo/ui/phone/task-card";
import { TickBox } from "@repo/ui/phone/box";
import { asRoute } from "@/lib/href";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { ActionItemWhoChip } from "../events/action-item-who";
import { handActionItemTask } from "../events/suggestion-change";
import { eventPath, makeTaskOfItemPath, taskPath } from "../shell/places";
import { IconButton } from "@repo/ui/phone/icon-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { errorToast, tellNoticeAs, toast } from "@repo/ui/phone/toast";
import { ViewWord } from "@repo/ui/phone/view-word";
import { CutSection } from "./cut-section";
import { memberFace } from "@repo/hooks/member-face";
import { useMemberDisplayNames } from "@repo/hooks";
import { Face } from "@repo/ui/phone/face";

const copy = MINUTES_PAGE_COPY.tasks;
const notify = tellNoticeAs("minutes-tasks: line");

/**
 * Every task a meeting made, on a page of its own: Open with how many are
 * overdue, Done, then what never became a task. Whose tasks is the word in
 * the list's heading, All or Mine (Paul, 2026-12-01: no switcher over a
 * list). Until the marks are read none of it shows: any item may already be a
 * task. Web's `MinutesTasks` (`apps/web/frapp/minutes/minutes-tasks.tsx`).
 */
export function MinutesTasks({
  meetingId,
  tasks,
}: {
  meetingId: string;
  tasks: PostedMinutes["tasks"];
}) {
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
      <ErrorCard
        title={copy.cantLoad}
        error={tasks.error}
        retrying={tasks.retrying}
        onRetry={tasks.retry}
      />
    );
  }
  return <Tasks meetingId={meetingId} tasks={tasks} />;
}

function Tasks({
  meetingId,
  tasks,
}: {
  meetingId: string;
  tasks: Extract<PostedMinutes["tasks"], { status: "ready" }>;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<MinutesTasksFilter>("all");
  const { hold } = usePaidWriteHold();
  const boxOf = useYoursBoxes(tasks.open, notify, hold !== null);
  // New task's own screen over this one, so Back comes here again.
  const makeTask = (row: MinutesTaskRow) => {
    handActionItemTask({ meetingId, row });
    router.push(asRoute(makeTaskOfItemPath()));
  };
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
                  track="Minutes tasks whose"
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
                      onMakeTask={() => makeTask(row)}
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
  const router = useRouter();
  const who = faces[0];
  const opens = event ? eventPath(event.id) : taskId ? taskPath(taskId) : null;
  return (
    <PressedTask
      track="minutes-tasks: open"
      title={title}
      line={meta}
      late={status === "overdue"}
      box={event ? null : (box ?? (status === null ? "free" : null))}
      symbol={event ? "calendar" : who ? undefined : "people"}
      {...(!event && who
        ? { lead: <Face size="medium" {...memberFace(names, who)} /> }
        : {})}
      onOpen={opens ? () => router.push(asRoute(opens)) : undefined}
    />
  );
}

/**
 * One nobody has been given, for a reader who may give tasks (#6062):
 * Assign, a people pill whose picks make the task theirs once the finder
 * closes, and Make a task, New task's own screen opened on the item. The
 * card turns into an Open task.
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
          track="minutes-tasks: make task of"
          symbol="task"
          size="small"
          label={copy.makeTaskOf(row.title)}
          onPress={onMakeTask}
        />
      }
    >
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
    </WrittenTask>
  );
}
