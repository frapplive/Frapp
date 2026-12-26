"use client";

import type { WaitingOnYou } from "@repo/hooks/calendar-task-view";
import { useTaskRowMenu } from "../tasks/task-menu";
import { S } from "../ui/symbol";
import { PressedTask, TaskFace } from "../ui/task-card";
import { useTaskPanel, useTaskPanelHref } from "./calendar-panel";

/**
 * One thing waiting on an officer, on Calendar and its Tasks page: whose it is
 * and what they did. It opens beside the list, and a right click is the task's
 * menu, which can confirm it there and then (#8003).
 */
export function WaitingCard({
  waiting: { taskId, title, line, from },
}: {
  waiting: WaitingOnYou;
}) {
  return (
    <PressedTask
      track="Waiting on you"
      title={title}
      line={line}
      icon={S.task}
      lead={from ? <TaskFace userId={from} /> : undefined}
      href={useTaskPanelHref()(taskId)}
      current={taskId === useTaskPanel()}
      {...useTaskRowMenu({ taskId, title })}
    />
  );
}
