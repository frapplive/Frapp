"use client";

import type { FoundFlow, FoundRow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { MarkTick } from "../../ui/choice-mark";
import { cn } from "../../ui/cn";
import { Spinner } from "../../ui/spinner";
import { Stage, useAround } from "../stage";
import { Says } from "../words";

/**
 * The chapter being made: a row for each thing it gets, ticked when it has it,
 * while the room gains something for each. There is nothing to press, it goes
 * on by itself, and the browser's Back does nothing: there may be a chapter a
 * moment later.
 */
export function SettingUpStep({ flow }: { flow: FoundFlow }) {
  const title = START_WORDS.settingUp(flow.name);
  return (
    <Stage step="setting-up" label={title} view={flow.house} browserBack="stay">
      <Says title={title} />
      <Rows rows={flow.rows} />
    </Stage>
  );
}

function Rows({ rows }: Pick<FoundFlow, "rows">) {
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
function Mark({ state }: Pick<FoundRow, "state">) {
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
