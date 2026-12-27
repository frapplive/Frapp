"use client";

import { Button } from "./button";
import { cn } from "./cn";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * A question's answers as separate pills, the one picked in white: a vote's
 * Yes, No and Abstain (#7674). Any of them can be pressed again to change it.
 *
 * Every pill records its press under the same `track`, never its answer, so
 * nothing that leaves the page tells a secret vote's answers apart. And each
 * is a button of its own, so moving between them with a key answers nothing.
 * Both are what set it apart from `Choice`.
 */
export function AnswerPills<T extends string>({
  options,
  onPick,
  label,
  track,
  size = "row",
}: {
  options: readonly { answer: T; label: string; picked: boolean }[];
  onPick: (answer: T) => void;
  /** What is being answered, for a screen reader. */
  label: string;
  /** The one name every pill's press is recorded under. */
  track: string;
  /**
   * `row` in a list; `stage` where a page is about the question: the answers
   * fill its line between them, and the one already picked is pressed again to
   * go on with it; `reply` to a question Frapp asks in a conversation.
   */
  size?: "row" | "stage" | "reply";
}) {
  const stage = size === "stage";
  const small = size === "row";
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("fr:flex fr:flex-wrap", GAP_CLASSES[size])}
    >
      {options.map(({ answer, label: words, picked }) => (
        <Button
          key={answer}
          track={track}
          variant={picked ? "main" : "quiet"}
          size={stage ? "stage" : small ? "small" : "base"}
          snug={small}
          aria-pressed={picked}
          onClick={() => {
            if (!picked || stage) onPick(answer);
          }}
          className={stage ? "fr:grow fr:basis-0" : undefined}
        >
          {stage && picked ? <Symbol name="check" /> : null}
          {words}
        </Button>
      ))}
    </div>
  );
}

const GAP_CLASSES = {
  row: "fr:gap-1.5",
  stage: "fr:gap-2.5",
  reply: "fr:gap-2",
} as const;
