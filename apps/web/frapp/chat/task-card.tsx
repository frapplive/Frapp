"use client";

import type { TaskPayload } from "@repo/chat-core/cards";
import { TASK_ACTION_LABELS } from "@repo/hooks";
import { useChatTaskCard } from "@repo/hooks/use-chat-task-card";
import { taskPagePath } from "../tasks/task-paths";
import { PressedTask, TaskFace } from "../ui/task-card";
import { tellNoticeAs } from "../ui/toast";
import { usePaidWriteHold } from "./chapter-modules";
import type { RowKit } from "./row-kit";

const notify = tellNoticeAs("task-card: line");

/**
 * A task posted in a conversation: the card a task has everywhere, and the one
 * step the viewer can take from here (`useChatTaskCard`, the rules web and the
 * phone share). What takes more than a press is on the task's page, which the
 * card opens.
 */
export function TaskCard({
  payload,
  confirmed,
  kit,
}: {
  payload: TaskPayload;
  /** The message is on the server: a card still sending takes no action. */
  confirmed: boolean;
  kit: RowKit;
}) {
  const { lead, line, late, label, opens, confirm } = useChatTaskCard({
    payload,
    confirmed,
    viewerId: kit.viewerId,
    nameOf: kit.nameOf,
    hold: usePaidWriteHold(),
    notify,
  });
  return (
    <div className="fr:mt-1.5 fr:max-w-dialog">
      <PressedTask
        track="Chat task"
        title={payload.title}
        line={line}
        label={label}
        late={late}
        box={
          lead.kind === "box"
            ? (lead.box ?? (lead.done ? "done" : "open"))
            : null
        }
        lead={
          lead.kind === "face" ? (
            <TaskFace userId={lead.userId} name={lead.name} />
          ) : undefined
        }
        take={
          confirm && {
            ...confirm,
            word: TASK_ACTION_LABELS.confirm,
            label: `${TASK_ACTION_LABELS.confirm} ${payload.title}`,
            track: "Confirm",
          }
        }
        href={opens ? taskPagePath(payload.task_id) : undefined}
      />
    </div>
  );
}
