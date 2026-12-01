"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { taskDueLine, useNow, useTaskMention } from "@repo/hooks";
import {
  remindedTimesLabel,
  TASK_MENTION_HIDDEN_LABEL,
} from "@repo/validation";
import { FOCUS_RING_OFFSET } from "@/components/ui/focus";
import { tasksTaskLink } from "@/lib/tasks/task-links";
import { cn } from "@/lib/utils";

/**
 * A task mentioned in a message (#6485, `spec/behavior/chat/README.md`
 * § Mentioning a task): one inline chip where the body holds the task's
 * address, the way Linear and GitHub draw an issue reference inside prose.
 *
 * The body carries no title, so the chip asks for it (`useTaskMention`), as
 * the reader may see it:
 *
 * - `ok`: the task's state mark (a ring, or the done check the task row
 *   draws), its title, then quiet facts: who has it, its due (danger once
 *   overdue, `taskDueLine` as the board and the chat task card read it), and
 *   "Reminded N times" once anyone has. A click opens the task panel
 *   (`/activity?task=<id>`).
 * - `hidden`: "a task", no title, and it doesn't open.
 * - `removed`: "Removed task", muted.
 * - not read yet: "Task" in the same box, so nothing moves when it lands.
 *
 * Neutral, never the mention amber or the accent: the amber chip means a
 * person was pinged (`chip.ts` `MENTION_CHIP`), and the accent is not a
 * record's colour (`foundations.md` § Where the accent goes). The edge is a
 * ring rather than a border so the chip never grows the line it sits in.
 */

/** The chip's box, shared by the message body and the composer's draft. */
export const TASK_MENTION_CHIP = [
  "inline-flex max-w-full items-center gap-1 rounded-[5px] px-1 align-bottom",
  "bg-popover text-foreground ring-1 ring-inset ring-border",
].join(" ");

/** The ring or check before the title: the task row's state mark, small. */
function TaskStateMark({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-task-mention-mark={done ? "done" : "open"}
      className={cn(
        "flex h-3 w-3 shrink-0 items-center justify-center rounded-full border",
        done
          ? "border-success bg-success text-success-foreground"
          : "border-control-edge",
      )}
    >
      {done ? <Check className="h-2 w-2" strokeWidth={3} /> : null}
    </span>
  );
}

/** What the chip says, for one read of the task. */
export function TaskMentionChip({
  taskId,
  interactive = true,
  pickedTitle = null,
  className,
}: {
  taskId: string;
  /**
   * False in the composer's draft, where the chip is a word being written,
   * not a way out of the box: it draws the same, without the facts or a link.
   */
  interactive?: boolean;
  /** The title as picked, shown while the read is on its way. */
  pickedTitle?: string | null;
  className?: string;
}) {
  const { data } = useTaskMention(taskId);
  const now = useNow();
  const box = cn(TASK_MENTION_CHIP, className);

  // Loading, or a read that failed (a network error, or the chapter turned
  // Tasks off): the neutral "Task", never "Removed task", which would say the
  // task was deleted when nobody knows that.
  if (data === undefined) {
    return (
      <span className={box} data-task-mention={taskId} data-state="loading">
        <TaskStateMark done={false} />
        <span
          className={cn(
            "min-w-0 truncate",
            !pickedTitle && "text-muted-foreground",
          )}
        >
          {pickedTitle || "Task"}
        </span>
      </span>
    );
  }

  if (data === null || data.state === "removed") {
    return (
      <span className={box} data-task-mention={taskId} data-state="removed">
        <TaskStateMark done={false} />
        <span className="text-muted-foreground">Removed task</span>
      </span>
    );
  }

  if (data.state === "hidden" || !data.title) {
    return (
      <span className={box} data-task-mention={taskId} data-state="hidden">
        <TaskStateMark done={false} />
        <span className="text-muted-foreground">
          {TASK_MENTION_HIDDEN_LABEL}
        </span>
      </span>
    );
  }

  const done = Boolean(data.done);
  const title = (
    <span
      className={cn(
        "min-w-0 truncate",
        done && "text-muted-foreground line-through",
      )}
    >
      {data.title}
    </span>
  );

  if (!interactive) {
    return (
      <span className={box} data-task-mention={taskId} data-state="ok">
        <TaskStateMark done={done} />
        {title}
      </span>
    );
  }

  const due = taskDueLine(
    data.due_at ?? data.due_date,
    data.status ?? (done ? "COMPLETED" : "TODO"),
    new Date(now),
  );
  const reminded = remindedTimesLabel(data.reminder_count);
  // A done task says Done, as the phone's chip does, not its old due date.
  const facts = [
    data.assignee_name ? { text: data.assignee_name, danger: false } : null,
    done
      ? { text: "Done", danger: false }
      : due
        ? { text: due.text, danger: due.overdue }
        : null,
  ].filter((fact): fact is { text: string; danger: boolean } => fact !== null);

  return (
    <Link
      href={tasksTaskLink(taskId)}
      className={cn(box, "hover:bg-card-hover", FOCUS_RING_OFFSET)}
      data-task-mention={taskId}
      data-state="ok"
      aria-label={[
        `Task: ${data.title}`,
        done ? "done" : null,
        ...facts.map((fact) => fact.text),
        reminded,
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <TaskStateMark done={done} />
      {title}
      {facts.length > 0 ? (
        // The facts give way before the title does (rulebook § 2: a row's
        // title never gives way to its facts).
        <span
          className="min-w-0 shrink-[3] truncate text-caption text-muted-foreground"
          aria-hidden="true"
        >
          {facts.map((fact, index) => (
            <span key={fact.text}>
              {index > 0 ? " · " : null}
              <span className={cn(fact.danger && "text-destructive-text")}>
                {fact.text}
              </span>
            </span>
          ))}
        </span>
      ) : null}
      {reminded ? (
        // Last, as on the phone, and never truncated: the count is what a
        // reminder is about, so the other facts give way first (#6485
        // captures at 576 and 375).
        <span
          className="shrink-0 whitespace-nowrap text-caption text-muted-foreground"
          aria-hidden="true"
        >
          {facts.length > 0 ? "· " : null}
          {reminded}
        </span>
      ) : null}
    </Link>
  );
}
