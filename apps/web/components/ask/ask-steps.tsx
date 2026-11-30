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
import { FOCUS_RING } from "@/components/ui/focus";
import { cn } from "@/lib/utils";

/**
 * One icon per kind of read (#5427). Lucide outlines, as the proposal card's
 * marks are; the phone draws the same pictures (`ask-step-glyphs.tsx`).
 */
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

/** The working mark: a small gold ring that turns, or holds still half gold with Reduce Motion. */
function ThinkingRing() {
  return (
    <span
      aria-hidden="true"
      className="size-[13px] shrink-0 rounded-full border-2 border-gold-ask-border border-t-gold-ask-text motion-safe:animate-spin motion-reduce:border-r-gold-ask-text"
    />
  );
}

/**
 * Ask's working state as one small grey line above the answer (#6287, Paul
 * 2026-11-29: "just make it a carrot above and say, thought for X seconds";
 * `spec/ui/design-system/components.md` §11). While Frapp works it reads
 * "Thinking" beside a turning ring; once the answer or card begins it says
 * how long it thought. Its caret opens one short row per kind of thing read
 * (`askReadRows`) and closes them again. The phone draws the same.
 *
 * Nothing moves under the reader: the line is one line tall from the moment
 * the question is sent, and only its words change.
 */
export function AskSteps({
  turn,
}: {
  turn: AskThinkingTurn & { steps?: readonly AskWorkStep[] | undefined };
}) {
  const [open, setOpen] = useState(false);
  const line = askThinkingLine(turn);
  if (!line) return null;
  const rows = askReadRows(turn.steps ?? []);
  const words = (
    <>
      {line.thinking ? <ThinkingRing /> : null}
      <span className="truncate">{line.words}</span>
    </>
  );
  const lineClass =
    "inline-flex h-6 max-w-full items-center gap-1.5 self-start text-caption text-muted-foreground";
  return (
    <div className="flex flex-col gap-1">
      {rows.length === 0 ? (
        <span className={lineClass}>{words}</span>
      ) : (
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${line.words}. ${open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}`}
          onClick={() => setOpen((was) => !was)}
          className={cn(
            lineClass,
            // A finger gets a 44px target without the line growing taller.
            "relative rounded-[6px] hover:text-foreground pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.5",
            FOCUS_RING,
          )}
        >
          {words}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-[13px] shrink-0 motion-safe:transition-transform",
              open && "rotate-180",
            )}
            strokeWidth={2.4}
          />
        </button>
      )}
      {open && rows.length > 0 ? (
        <ul className="mb-0.5 ml-[5px] flex flex-col border-l border-input pl-3.5">
          {rows.map((row) => {
            const Icon = KIND_ICONS[row.kind];
            return (
              <li
                key={row.kind}
                aria-label={askReadRowSpoken(row)}
                className="flex h-[27px] min-w-0 items-center gap-2 text-sm"
              >
                <Icon
                  aria-hidden="true"
                  className="size-[15px] shrink-0 text-muted-foreground"
                  strokeWidth={1.8}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "shrink-0 font-semibold",
                    row.failed ? "text-muted-foreground" : "text-foreground",
                  )}
                >
                  {row.title}
                </span>
                {row.detail ? (
                  <span
                    aria-hidden="true"
                    className="truncate text-caption text-muted-foreground"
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
