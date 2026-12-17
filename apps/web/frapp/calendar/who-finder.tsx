"use client";

import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  WHO_FINDER_WORDS,
  whoChoicesMatching,
  type WhoChoice,
} from "@repo/hooks/event-who-choices";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { Popover } from "../ui/popover";
import { EmptyLine } from "../ui/states";
import { S } from "../ui/symbol";

/**
 * The people and roles finder (R15Calendar, "Finding a name"): a search
 * over the chapter's tiers, roles and members, one list, where each line is
 * ticked or not, so adding several is a few letters and a press each. What
 * it lists is `useWhoChoices` (`@repo/hooks/event-who-choices`), which the
 * phone's sheet reads too. Each tick changes the form at once; Done only
 * closes it.
 *
 * A line reads the way the chapter's people already look elsewhere
 * (2026-12-17, Paul: "adding photos or role colors or name colors might add
 * to the experience. can we make the selection process feel more natural?"):
 * a person's photo or tinted initials and their name in their role's
 * colour with their title, as a chat row draws them; a set's mark in its
 * role's colour, as the `@` list draws it. The whole line is the press, and
 * a check at its end says it is picked, as Linear's and Slack's people
 * pickers read. Enter in the search picks the first line found and clears
 * the search for the next name; the arrows walk the lines.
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
  const list = useRef<HTMLUListElement>(null);
  const found = whoChoicesMatching(choices, query);
  const lines = () =>
    Array.from(
      list.current?.querySelectorAll<HTMLButtonElement>("[data-who-line]") ??
        [],
    );
  // Enter picks the first line found and clears the search, so the next
  // name is a few more letters; Down moves into the lines.
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && query.trim()) {
      event.preventDefault();
      const first = found[0];
      if (first && !picked(first)) onToggle(first, true);
      setQuery("");
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      lines()[0]?.focus();
    }
  };
  // Up and Down walk the lines; Up from the first goes back to the search.
  const walk = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const all = lines();
    const at = all.findIndex((line) => line === document.activeElement);
    const next = at + (event.key === "ArrowDown" ? 1 : -1);
    if (next < 0) {
      list.current
        ?.closest("[data-who-finder]")
        ?.querySelector<HTMLInputElement>("input")
        ?.focus();
      return;
    }
    all[Math.min(next, all.length - 1)]?.focus();
  };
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
      <div data-who-finder="" className="fr:flex fr:min-h-0 fr:flex-col fr:gap-3">
        <SearchField
          size="base"
          autoFocus
          label={search}
          placeholder={search}
          value={query}
          onChange={setQuery}
          onKeyDown={keys}
        />
        {loading && choices.length === 0 ? (
          <EmptyLine>{WHO_FINDER_WORDS.loading}</EmptyLine>
        ) : found.length === 0 ? (
          <EmptyLine>{none}</EmptyLine>
        ) : (
          <ul
            ref={list}
            aria-label={label}
            onKeyDown={walk}
            className="fr:m-0 fr:flex fr:max-h-popover fr:min-h-0 fr:shrink fr:list-none fr:flex-col fr:gap-0.5 fr:overflow-y-auto fr:p-0"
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
                        "fr:m-0 fr:px-2.5 fr:pb-1 fr:text-meta fr:text-text-muted",
                        index > 0 && "fr:pt-2.5",
                      )}
                    >
                      {heading}
                    </p>
                  ) : null}
                  <WhoLine
                    choice={choice}
                    on={on}
                    onPress={() => onToggle(choice, !on)}
                  />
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

/**
 * One line: what it is at a glance (a face, or a set's mark), its name and
 * what it reaches or who they are, and a check at the end once picked. The
 * whole line is the press, as a checkbox, so a screen reader hears it ticked.
 */
function WhoLine({
  choice,
  on,
  onPress,
}: {
  choice: WhoChoice;
  on: boolean;
  onPress: () => void;
}) {
  const look = choice.kind === "person" ? choice.look : undefined;
  const detail = choice.kind === "role" ? choice.detail : look?.title;
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      data-who-line=""
      onClick={onPress}
      className={cn(
        "fr:flex fr:w-full fr:min-h-menu-row fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-tile fr:border-0 fr:px-2.5 fr:py-1.5 fr:text-left fr:text-text fr:hover:bg-fill-hover",
        on ? "fr:bg-fill-active" : "fr:bg-transparent",
        FOCUS_CLASS,
      )}
    >
      <span aria-hidden="true" className="fr:flex fr:shrink-0">
        <WhoLead choice={choice} />
      </span>
      <span className="fr:min-w-0 fr:flex-1">
        <span
          className="fr:block fr:truncate fr:text-label fr:font-medium"
          // Their name in their role's colour, as a chat row paints it
          // (`roleColorFor`, contrast-checked); plain without one.
          style={look?.color ? { color: look.color } : undefined}
        >
          {choice.name}
        </span>
        {detail ? (
          <span className="fr:block fr:truncate fr:text-meta fr:text-text-muted">
            {detail}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className="fr:grid fr:size-icon fr:shrink-0 fr:place-items-center fr:[&>svg]:size-icon-small"
      >
        {on ? <S.check /> : null}
      </span>
    </button>
  );
}

/** A person's photo or initials, or a set's mark in its role's colour. */
function WhoLead({ choice }: { choice: WhoChoice }) {
  if (choice.kind === "person") {
    return (
      <Face
        name={choice.name}
        src={choice.look?.src ?? null}
        tint={choice.look?.tint ?? null}
        size="small"
      />
    );
  }
  const mark = choice.mark ?? "role";
  const Mark =
    mark === "chapter" ? S.everyone : mark === "tier" ? S.tier : S.people;
  return (
    <Face name={choice.name} shape="thing" size="small">
      <span
        className="fr:grid fr:place-items-center fr:[&>svg]:size-icon-small"
        // A role's own colour, by its chip's rule, as the `@` list's role
        // rows wear it (#7614).
        style={choice.color ? { color: choice.color } : undefined}
      >
        <Mark />
      </span>
    </Face>
  );
}
