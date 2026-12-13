"use client";

import { useState } from "react";
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  Clock,
  Dot,
  FileSearch,
  FileText,
  Hash,
  ListChecks,
  CircleDashed,
  MessagesSquare,
  NotebookText,
  Star,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  ASK_COPY,
  askReadRowSpoken,
  askReadRows,
  askThinkingLine,
  type AskStepKind,
  type AskThinkingTurn,
  type AskWorkStep,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { usePointWords } from "@repo/hooks/use-point-words";

/** One symbol per kind of read, as today's web and the phone draw them. */
const KIND_ICONS: Record<AskStepKind, LucideIcon> = {
  chat: MessagesSquare,
  channels: Hash,
  records: FileSearch,
  document: FileText,
  minutes: NotebookText,
  events: CalendarDays,
  attendance: UserCheck,
  people: Users,
  tasks: ListChecks,
  points: Star,
  dues: Wallet,
  hours: Clock,
  backwork: BookOpen,
  other: Dot,
};

const LINE_CLASS =
  "fr:inline-flex fr:h-6 fr:max-w-full fr:items-center fr:gap-1.5 fr:self-start fr:text-meta fr:text-text-muted";

/**
 * What Frapp is doing, as one small grey line above the answer (R11Answer,
 * R6AskSteps3; Paul 2026-11-29: "just make it a carrot above and say,
 * thought for X seconds"). "Thinking" while it works, then how long it
 * thought, with a caret that opens one short row per kind of thing it read
 * (`askReadRows`). The line is one line tall from the moment the question
 * is sent, and only its words change, so nothing under it moves.
 */
export function AskSteps({
  turn,
}: {
  turn: AskThinkingTurn & { steps?: readonly AskWorkStep[] | undefined };
}) {
  const pointWords = usePointWords();
  const [open, setOpen] = useState(false);
  const line = askThinkingLine(turn);
  if (!line) return null;
  const rows = askReadRows(turn.steps ?? [], pointWords);
  const words = (
    <>
      {line.thinking ? (
        // Still, not turning: the new look has no looping motion.
        <CircleDashed
          aria-hidden="true"
          className="fr:size-icon-small fr:shrink-0"
        />
      ) : null}
      <span className="fr:truncate">{line.words}</span>
    </>
  );
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      {rows.length === 0 ? (
        <span className={LINE_CLASS}>{words}</span>
      ) : (
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${line.words}. ${open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}`}
          onClick={() => setOpen((was) => !was)}
          className={cn(
            LINE_CLASS,
            "fr:cursor-pointer fr:rounded-mark fr:border-0 fr:bg-transparent fr:p-0 fr:hover:text-text",
            FOCUS_CLASS,
          )}
        >
          {words}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "fr:size-icon-small fr:shrink-0 fr:motion-safe:transition-transform",
              open && "fr:rotate-180",
            )}
          />
        </button>
      )}
      {open && rows.length > 0 ? (
        <ul className="fr:m-0 fr:ml-1.5 fr:flex fr:list-none fr:flex-col fr:border-l fr:border-line-strong fr:py-0.5 fr:pl-3.5">
          {rows.map((row) => {
            const Icon = KIND_ICONS[row.kind];
            return (
              <li
                key={row.kind}
                aria-label={askReadRowSpoken(row)}
                className="fr:flex fr:h-7 fr:min-w-0 fr:items-center fr:gap-2 fr:text-label"
              >
                <Icon
                  aria-hidden="true"
                  className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "fr:shrink-0 fr:font-semibold",
                    row.failed ? "fr:text-text-muted" : "fr:text-text",
                  )}
                >
                  {row.title}
                </span>
                {row.detail ? (
                  <span
                    aria-hidden="true"
                    className="fr:truncate fr:text-meta fr:text-text-muted"
                  >
                    {row.detail}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
