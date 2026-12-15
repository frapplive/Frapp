"use client";

import { useContext } from "react";
import Link from "next/link";
import { taskMentionShown, useNowDate, useTaskMention } from "@repo/hooks";
import { taskPagePath } from "../tasks/task-paths";
import { S } from "../ui/symbol";
import { OnAccentContext } from "./on-accent";
import { OverBackgroundContext } from "./over-background";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";

/**
 * A task a message links, as a pill in its words (R6Composer, "Linking an
 * event, task or document": "It lands in the message as a pill"; #6450 step
 * 3e): the plus's Task symbol, the title, then the chip's facts, who has it,
 * its due or "Done" and "Reminded N times" (`taskMentionShown`, which the
 * phone's chip reads too). The body holds only the task's token, so each
 * reader asks for the title (`useTaskMention`), and a reader who can't see
 * the task reads "a task", which opens nothing. A task they can see opens
 * its panel, as the task card's "Open task" does.
 */
export function TaskPill({ taskId }: { taskId: string }) {
  const read = useTaskMention(taskId);
  // The shared clock, so a due turns overdue while the channel stays open.
  const shown = taskMentionShown(read.data, useNowDate());
  const overBackground = useContext(OverBackgroundContext);
  const onAccent = useContext(OnAccentContext);
  const body = (
    <>
      <S.done
        aria-hidden="true"
        className="fr:mr-1 fr:inline fr:size-icon-small fr:shrink-0 fr:align-text-bottom"
      />
      <span>{shown.title}</span>
      {shown.facts.map((fact) => (
        <span
          key={fact.text}
          className={cn(
            "fr:font-regular",
            fact.overdue ? "fr:text-bad" : "fr:text-text-faint",
          )}
        >
          {/* A non-breaking space before "·", so a line never starts on
              it, and each fact's own spaces hold it together, as the
              phone's chip does; the pill may still break between facts. */}
          {`\u00a0· ${fact.text.replace(/ /g, "\u00a0")}`}
        </span>
      ))}
    </>
  );
  const pillClass = cn(
    "fr:rounded-chip fr:box-decoration-clone fr:px-1.5 fr:py-0.5 fr:font-semibold fr:no-underline",
    // Opaque over a chat background (`OverBackgroundContext` says why) and
    // on the viewer's own bubble (`OnAccentContext`).
    overBackground || onAccent ? "fr:bg-raised" : "fr:bg-fill-active",
    shown.muted || shown.done ? "fr:text-text-muted" : "fr:text-text",
  );
  if (!shown.opens) {
    return (
      <span className={pillClass} data-task-mention={taskId}>
        {body}
      </span>
    );
  }
  return (
    <Link
      href={taskPagePath(taskId)}
      data-task-mention={taskId}
      className={cn(pillClass, FOCUS_CLASS)}
    >
      {body}
    </Link>
  );
}
