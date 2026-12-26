"use client";

import { Button } from "./button";
import { cn } from "./cn";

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
  className,
}: {
  options: readonly { answer: T; label: string; picked: boolean }[];
  onPick: (answer: T) => void;
  /** What is being answered, for a screen reader. */
  label: string;
  /** The one name every pill's press is recorded under. */
  track: string;
  /**
   * `row` in a list; `stage` where a page is about the question; `reply` to a
   * question Frapp asks in a conversation.
   */
  size?: "row" | "stage" | "reply";
  className?: string;
}) {
  const stage = size === "stage";
  const small = size === "row";
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "fr:flex fr:flex-wrap",
        small ? "fr:gap-1.5" : "fr:gap-2",
        stage && "fr:w-full fr:justify-center",
        className,
      )}
    >
      {options.map(({ answer, label: words, picked }) => (
        <Button
          key={answer}
          track={track}
          variant={picked ? "main" : "quiet"}
          size={small ? "small" : "base"}
          snug={small}
          aria-pressed={picked}
          onClick={() => {
            if (!picked) onPick(answer);
          }}
          // One width where there is room for it, else each its own words'.
          className={
            stage ? "fr:max-w-pane-title-floor fr:grow fr:basis-0" : undefined
          }
        >
          {words}
        </Button>
      ))}
    </div>
  );
}
