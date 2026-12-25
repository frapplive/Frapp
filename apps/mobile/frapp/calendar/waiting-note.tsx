import { useRouter } from "expo-router";
import { useMemberDisplayNames } from "@repo/hooks";
import type { WaitingOnYou } from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import type { NoteSize } from "@repo/ui/phone/note";
import { asRoute } from "@/lib/href";
import { taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { Face } from "../ui/face";
import { PressedNote } from "../ui/notes";

/**
 * One thing waiting on an officer, on Calendar and its Tasks page: whose it is
 * and what they did. It opens the task, and a long press is the task's menu,
 * which can confirm it there and then (#8003).
 */
export function WaitingNote({
  waiting,
  size,
}: {
  waiting: WaitingOnYou;
  size: NoteSize;
}) {
  const { taskId, title, line, from } = waiting;
  const router = useRouter();
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const warm = useWarmRecord();
  const menu = useTaskRowMenu(taskId);
  return (
    <PressedNote
      track="Waiting on you"
      title={title}
      line={line}
      symbol="task"
      lead={
        from ? (
          <Face
            name={nameFor(from) ?? null}
            src={avatarFor(from)}
            tint={avatarTintFor(from)}
          />
        ) : undefined
      }
      size={size}
      menu={menu}
      onPressIn={() => warm({ kind: "task", id: taskId })}
      onOpen={() => router.push(asRoute(taskPath(taskId)))}
    />
  );
}
