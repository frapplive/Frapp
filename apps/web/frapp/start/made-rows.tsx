"use client";

import type { CouncilRow } from "@repo/hooks/use-council-flow";
import type { FoundRow } from "@repo/hooks/use-found-flow";
import { MarkTick } from "../ui/choice-mark";
import { cn } from "../ui/cn";
import { Spinner } from "../ui/spinner";
import { useAround } from "./stage";

type MadeRow = FoundRow | CouncilRow;

/** What a new chapter or council gets, each one ticked when it has it. */
export function MadeRows({ rows }: { rows: readonly MadeRow[] }) {
  const { beside } = useAround();
  return (
    <ul
      aria-live="polite"
      className={cn(
        "fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2.5 fr:p-0 fr:pb-2",
        beside ? "fr:self-start" : "fr:self-center",
      )}
    >
      {rows.map(({ key, words, state, spoken }) => (
        <li key={key} className="fr:flex fr:items-center fr:gap-2.5">
          <Mark state={state} />
          <span className="fr:sr-only">{spoken}</span>
          <span
            aria-hidden="true"
            className={cn(
              "fr:min-w-0 fr:text-body fr:wrap-anywhere fr:transition-colors",
              state === "done" ? "fr:text-text" : "fr:text-text-faint",
            )}
          >
            {words}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Turning, ticked, or left as it was where it couldn't be read. */
function Mark({ state }: Pick<MadeRow, "state">) {
  if (state === "doing") return <Spinner />;
  return (
    <span
      aria-hidden="true"
      className={cn(
        "fr:grid fr:size-icon fr:shrink-0 fr:place-items-center fr:rounded-full",
        state === "done"
          ? "fr:bg-house-gold"
          : "fr:border-2 fr:border-text-off",
      )}
    >
      {state === "done" ? <MarkTick /> : null}
    </span>
  );
}
