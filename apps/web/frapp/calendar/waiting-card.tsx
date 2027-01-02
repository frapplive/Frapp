"use client";

import type { WaitingOnYou } from "@repo/hooks/calendar-task-view";
import { useTaskRowMenu } from "../tasks/task-menu";
import { useOpenId } from "../shell/use-address";
import { taskPagePath } from "../tasks/task-paths";
import { PressedTask } from "@repo/ui/web/task-card";
import { memberFace } from "@repo/hooks/member-face";
import { useMemberDisplayNames } from "@repo/hooks";
import { Face } from "@repo/ui/web/face";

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
  const names = useMemberDisplayNames();
  return (
    <PressedTask
      track="Waiting on you"
      title={title}
      line={line}
      icon={"task"}
      lead={
        from ? <Face size="medium" {...memberFace(names, from)} /> : undefined
      }
      href={taskPagePath(taskId)}
      current={taskId === useOpenId("task")}
      {...useTaskRowMenu({ taskId, title })}
    />
  );
}
