"use client";

import { useState, type ReactNode } from "react";
import {
  WHO_FINDER_WORDS,
  whoChoicesMatching,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { cn } from "../ui/cn";
import { SearchField } from "../ui/field";
import { Popover } from "../ui/popover";
import { EmptyLine } from "../ui/states";

/**
 * The people and roles finder (R15Calendar, "Finding a name"): a search
 * over the chapter's tiers, roles and members, one list, where each line is
 * ticked or not, so adding several is a few letters and a press each. What
 * it lists is `useWhoChoices` (`@repo/hooks/event-who-choices`), which the
 * phone's sheet reads too. Each tick changes the form at once; Done only
 * closes it.
 */
export function WhoFinder({
  trigger,
  label,
  choices,
  loading,
  picked,
  onToggle,
  peopleOnly = false,
  words,
  defaultOpen = false,
  onDone,
  onDismiss,
}: {
  /** The button that opens it ("Add people or roles"); takes a ref. */
  trigger: ReactNode;
  label: string;
  choices: readonly WhoChoice[];
  loading: boolean;
  /** Whether a line is on the form now. */
  picked: (choice: WhoChoice) => boolean;
  onToggle: (choice: WhoChoice, on: boolean) => void;
  peopleOnly?: boolean;
  /**
   * The search's and the empty line's words, where the lines are more than
   * names and roles: a task's finder says "Find a name, role or tier".
   */
  words?: { search: string; none: string };
  /** Opens with the form, as a task's Reassign does (#8003). */
  defaultOpen?: boolean;
  /**
   * Done was pressed: where the picks are sent together rather than one
   * tick at a time (a minutes row's Assign, #6062).
   */
  onDone?: () => void;
  /** It closed any other way (Escape, a click outside): nothing is sent. */
  onDismiss?: () => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const found = whoChoicesMatching(choices, query);
  const search =
    words?.search ??
    (peopleOnly ? WHO_FINDER_WORDS.searchPeople : WHO_FINDER_WORDS.search);
  const none =
    words?.none ??
    (peopleOnly ? WHO_FINDER_WORDS.nonePeople : WHO_FINDER_WORDS.none);
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery("");
          onDismiss?.();
        }
      }}
      label={label}
      align="end"
      trigger={trigger}
    >
      {/* The list gives way when the window is short, so the search and
          Done always show inside it. */}
      <div className="fr:flex fr:min-h-0 fr:flex-col fr:gap-3">
        <SearchField
          size="base"
          autoFocus
          label={search}
          placeholder={search}
          value={query}
          onChange={setQuery}
        />
        {loading && choices.length === 0 ? (
          <EmptyLine>{WHO_FINDER_WORDS.loading}</EmptyLine>
        ) : found.length === 0 ? (
          <EmptyLine>{none}</EmptyLine>
        ) : (
          <ul
            aria-label={label}
            className="fr:m-0 fr:flex fr:max-h-popover fr:min-h-0 fr:shrink fr:list-none fr:flex-col fr:gap-2.5 fr:overflow-y-auto fr:p-0"
          >
            {found.map((choice, index) => {
              const on = picked(choice);
              // A heading where the lines change kind: Roles and tiers, People.
              const heading =
                choice.section && choice.section !== found[index - 1]?.section
                  ? choice.section
                  : null;
              return (
                <li key={`${choice.kind}:${choice.id}`}>
                  {heading ? (
                    <p
                      className={cn(
                        "fr:m-0 fr:pb-1.5 fr:text-meta fr:text-text-muted",
                        index > 0 && "fr:pt-2",
                      )}
                    >
                      {heading}
                    </p>
                  ) : null}
                  <Checkbox
                    checked={on}
                    onCheckedChange={(next) => onToggle(choice, next)}
                  >
                    <span className="fr:text-body fr:text-text">
                      {choice.name}
                    </span>
                    {choice.kind === "role" && choice.detail ? (
                      <span className="fr:block fr:text-meta fr:text-text-muted">
                        {choice.detail}
                      </span>
                    ) : null}
                  </Checkbox>
                </li>
              );
            })}
          </ul>
        )}
        <Button
          variant="main"
          size="small"
          className="fr:self-end"
          onClick={() => {
            setOpen(false);
            setQuery("");
            onDone?.();
          }}
        >
          {WHO_FINDER_WORDS.done}
        </Button>
      </div>
    </Popover>
  );
}
