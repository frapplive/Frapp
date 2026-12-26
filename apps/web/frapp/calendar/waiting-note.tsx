"use client";

import { useMemberDisplayNames } from "@repo/hooks";
import type { WaitingOnYou } from "@repo/hooks/calendar-task-view";
import type { NoteSize } from "@repo/ui/web/note";
import { useTaskRowMenu } from "../tasks/task-menu";
import { Face } from "../ui/face";
import { PressedNote } from "../ui/notes";
import { S } from "../ui/symbol";
import { useTaskPanel, useTaskPanelHref } from "./calendar-panel";

/**
 * One thing waiting on an officer, on Calendar and its Tasks page: whose it is
 * and what they did. It opens beside the list, and a right click is the task's
 * menu, which can confirm it there and then (#8003).
 */
export function WaitingNote({
  waiting,
  size,
}: {
  waiting: WaitingOnYou;
  size: NoteSize;
}) {
  const { taskId, title, line, from } = waiting;
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  const href = useTaskPanelHref()(taskId);
  const current = taskId === useTaskPanel();
  const { menu, menuLabel } = useTaskRowMenu({ taskId, title });
  return (
    <PressedNote
      track="Waiting on you"
      title={title}
      line={line}
      icon={S.task}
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
      menuLabel={menuLabel}
      href={href}
      current={current}
    />
  );
}
