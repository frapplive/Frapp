import { useRouter } from "expo-router";
import type { WaitingOnYou } from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { asRoute } from "@/lib/href";
import { taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { PressedTask } from "@repo/ui/phone/task-card";
import { memberFace } from "@repo/hooks/member-face";
import { useMemberDisplayNames } from "@repo/hooks";
import { Face } from "@repo/ui/phone/face";

/**
 * One thing waiting on an officer, on Calendar and its Tasks page: whose it is
 * and what they did. It opens the task, and a long press is the task's menu,
 * which can confirm it there and then (#8003).
 */
export function WaitingCard({
  waiting: { taskId, title, line, from },
}: {
  waiting: WaitingOnYou;
}) {
  const names = useMemberDisplayNames();
  const router = useRouter();
  const warm = useWarmRecord();
  const menu = useTaskRowMenu(taskId);
  return (
    <PressedTask
      track="Waiting on you"
      title={title}
      line={line}
      symbol="task"
      lead={
        from ? <Face size="medium" {...memberFace(names, from)} /> : undefined
      }
      menu={menu}
      onPressIn={() => warm({ kind: "task", id: taskId })}
      onOpen={() => router.push(asRoute(taskPath(taskId)))}
    />
  );
}
