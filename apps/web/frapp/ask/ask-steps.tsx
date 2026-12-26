"use client";

import { useState, type ReactNode } from "react";
import { ASK_STEP_SYMBOLS } from "@repo/hooks/ask-symbols";
import { usePointWords } from "@repo/hooks/use-point-words";
import { Crest } from "@repo/ui/web/crest";
import { ReadStep } from "@repo/ui/web/turn";
import {
  ASK_COPY,
  askReadRows,
  askThinkingLine,
  type AskThinkingTurn,
  type AskWorkStep,
} from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { S } from "../ui/symbol";

/** One line tall, whatever it says, so nothing under it moves. */
const LINE_CLASS =
  "fr:flex fr:h-7 fr:w-fit fr:max-w-full fr:items-center fr:self-start";
const THOUGHT_CLASS = cn(
  LINE_CLASS,
  "fr:gap-1 fr:text-body fr:text-text-muted",
);

/** The light behind the crest, breathing. It holds still under reduced motion. */
const breathes = (light: ReactNode) => (
  <span className="fr:block fr:size-full fr:motion-safe:animate-crest">
    {light}
  </span>
);

/**
 * What Frapp is doing, over its answer: in its gold beside its crest while it
 * works, what it is reading by name, then how long it thought (Paul,
 * 2026-11-29: "just make it a carrot above and say, thought for X seconds").
 * The caret opens one step per kind of thing it read (`askReadRows`). The
 * phone's `frapp/ask/ask-steps.tsx` mirrored.
 */
export function AskSteps({
  turn,
}: {
  turn: AskThinkingTurn & { steps?: readonly AskWorkStep[] | undefined };
}) {
  const pointWords = usePointWords();
  const [open, setOpen] = useState(false);
  const line = askThinkingLine(turn, pointWords);
  if (!line) return null;
  if (line.thinking) {
    return (
      <p
        className={cn(
          LINE_CLASS,
          "fr:m-0 fr:gap-2.5 fr:text-body-large fr:font-medium fr:text-house-gold",
        )}
      >
        <Crest light={breathes} />
        <span className="fr:relative fr:min-w-0 fr:truncate">{line.words}</span>
      </p>
    );
  }
  const rows = askReadRows(turn.steps ?? [], pointWords);
  if (rows.length === 0) {
    return <p className={cn("fr:m-0", THOUGHT_CLASS)}>{line.words}</p>;
  }
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${line.words}. ${open ? ASK_COPY.steps_hide : ASK_COPY.steps_show}`}
        onClick={() => setOpen((was) => !was)}
        className={cn(
          THOUGHT_CLASS,
          "fr:cursor-pointer fr:rounded-mark fr:border-0 fr:bg-transparent fr:p-0 fr:hover:text-text",
          FOCUS_CLASS,
        )}
      >
        <span className="fr:truncate">{line.words}</span>
        <S.expand
          aria-hidden="true"
          className={cn(
            "fr:size-icon-small fr:shrink-0 fr:motion-safe:transition-transform",
            open && "fr:rotate-180",
          )}
        />
      </button>
      {open ? (
        <ul className="fr:m-0 fr:list-none fr:p-0 fr:pt-2">
          {rows.map((row, index) => {
            const Icon = S[ASK_STEP_SYMBOLS[row.kind]];
            return (
              <li key={row.kind}>
                <ReadStep
                  icon={
                    <Icon
                      aria-hidden="true"
                      className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
                    />
                  }
                  words={row.words}
                  failed={row.failed}
                  last={index === rows.length - 1}
                />
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
