"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  WHO_FINDER_WORDS,
  whoChoiceDetail,
  whoChoiceSymbol,
  whoChoicesMatching,
  type WhoChoice,
  type WhoSubmit,
} from "@repo/hooks/event-who-choices";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { MENU_ITEM_CLASS } from "../ui/menu";
import { Popover } from "../ui/popover";
import { scrollWithin } from "../ui/scroll-within";
import { EmptyLine } from "../ui/states";
import { Symbol } from "@repo/ui/web/symbol";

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
 * pickers read. The focus stays in the search: the line Enter will take is
 * lit (the first match while there is a search), Up and Down move the
 * light, and Enter takes it and clears the search for the next name.
 */
export function WhoFinder({
  trigger,
  label,
  choices,
  loading,
  picked,
  held,
  onToggle,
  peopleOnly = false,
  words,
  everyone,
  disabled = false,
  once = false,
  submit,
  align = "end",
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
  /** Lines that can't change: someone already on the task (#8303). */
  held?: (choice: WhoChoice) => boolean;
  onToggle: (choice: WhoChoice, on: boolean) => void;
  peopleOnly?: boolean;
  /**
   * The search's and the empty line's words, where the lines are more than
   * names and roles: a task's finder says "Find a name, role or tier".
   */
  words?: { search: string; none: string };
  /** A line above the list: "Open to everyone", "Everyone who can see it". */
  everyone?: { label: string; on: boolean; onToggle: (on: boolean) => void };
  /** Hold ticks while a save is in flight (draws lines as waiting). */
  disabled?: boolean;
  /** Takes one pick: a press answers and closes it, so Done isn't drawn. */
  once?: boolean;
  /** Sends the picks together, in Done's place ("Add 2"). */
  submit?: WhoSubmit;
  /** Which edge the popover aligns to. */
  align?: "start" | "end";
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
  const listId = useId();
  // The line Enter takes, lit so it is seen before it is taken: the first
  // match while there is a search, or wherever the arrows put it.
  const [moved, setMoved] = useState<number | null>(null);
  const found = whoChoicesMatching(choices, query);
  const hasEveryone = Boolean(everyone && !query.trim());
  const offset = hasEveryone ? 1 : 0;
  const total = offset + found.length;
  const active =
    total === 0
      ? null
      : moved !== null
        ? Math.min(moved, total - 1)
        : query.trim()
          ? 0
          : null;
  const everyoneId = `${listId}-everyone`;
  const lineId = (index: number) => `${listId}-${index}`;
  const navId = (navIndex: number) =>
    hasEveryone && navIndex === 0 ? everyoneId : lineId(navIndex - offset);
  const typed = (next: string) => {
    setQuery(next);
    setMoved(null);
  };
  // Enter takes the lit line and, after a search, clears it for the next
  // name; Up and Down move the light. The focus stays in the search.
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    // An input method's Enter finishes the word; it picks nothing.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter" && active !== null) {
      event.preventDefault();
      if (disabled) return;
      if (hasEveryone && active === 0) {
        everyone!.onToggle(!everyone!.on);
        return;
      }
      const line = found[active - offset]!;
      if (held?.(line)) return;
      onToggle(line, !picked(line));
      if (once) setOpen(false);
      if (query.trim()) typed("");
    } else if (
      (event.key === "ArrowDown" || event.key === "ArrowUp") &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      total > 0
    ) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next =
        active === null
          ? step > 0
            ? 0
            : total - 1
          : Math.max(0, Math.min(total - 1, active + step));
      setMoved(next);
      scrollWithin(document.getElementById(navId(next)));
    }
  };
  const search =
    words?.search ??
    (peopleOnly ? WHO_FINDER_WORDS.searchPeople : WHO_FINDER_WORDS.search);
  const none =
    words?.none ??
    (peopleOnly ? WHO_FINDER_WORDS.nonePeople : WHO_FINDER_WORDS.none);
  return (
    <Popover
      track="who-finder: label"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          typed("");
          onDismiss?.();
        }
      }}
      label={label}
      align={align}
      trigger={trigger}
    >
      {/* The list gives way when the window is short, so the search and
          Done always show inside it. */}
      <div
        data-who-finder=""
        className="fr:flex fr:min-h-0 fr:flex-col fr:gap-3"
      >
        <SearchField
          size="base"
          className="fr:shrink-0"
          autoFocus
          label={search}
          placeholder={search}
          value={query}
          onChange={typed}
          onKeyDown={keys}
          controls={listId}
          activeDescendant={active !== null ? navId(active) : undefined}
        />
        {hasEveryone ? (
          <WhoLine
            id={everyoneId}
            choice={{
              kind: "role",
              id: "everyone",
              name: everyone!.label,
              mark: "chapter",
            }}
            on={everyone!.on}
            lit={active === 0}
            disabled={disabled}
            onPress={() => {
              if (!disabled) everyone!.onToggle(!everyone!.on);
            }}
          />
        ) : null}
        {loading && choices.length === 0 ? (
          <EmptyLine>{WHO_FINDER_WORDS.loading}</EmptyLine>
        ) : found.length === 0 ? (
          <EmptyLine>{none}</EmptyLine>
        ) : (
          <ul
            id={listId}
            aria-label={label}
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
                    id={lineId(index)}
                    choice={choice}
                    on={on}
                    lit={index + offset === active}
                    disabled={disabled}
                    held={held?.(choice)}
                    onPress={() => {
                      if (disabled) return;
                      onToggle(choice, !on);
                      if (!once) return;
                      setOpen(false);
                      typed("");
                    }}
                  />
                </li>
              );
            })}
          </ul>
        )}
        {submit ? (
          <div className="fr:flex fr:items-center fr:justify-end fr:gap-3">
            <Button
              label={submit.label}
              variant="main"
              size="small"
              track={submit.track}
              unmet={submit.unmet}
              pending={submit.pending}
              onClick={async () => {
                if (!(await submit.onPress())) return;
                setOpen(false);
                typed("");
              }}
            />
          </div>
        ) : once ? null : (
          <div className="fr:shrink-0 fr:self-end">
            <Button
              label={WHO_FINDER_WORDS.done}
              variant="main"
              size="small"

              onClick={() => {
                setOpen(false);
                typed("");
                onDone?.();
              }}
            />
          </div>
        )}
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
  id,
  choice,
  on,
  lit,
  disabled = false,
  held = false,
  onPress,
}: {
  id: string;
  choice: WhoChoice;
  on: boolean;
  /** The line Enter takes now. */
  lit: boolean;
  disabled?: boolean;
  /** Ticked for good: greyed, and a press does nothing. */
  held?: boolean;
  onPress: () => void;
}) {
  const look = choice.kind === "person" ? choice.look : undefined;
  const detail = whoChoiceDetail(choice);
  return (
    <button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-disabled={disabled || held || undefined}
      disabled={disabled || held}
      tabIndex={-1}
      data-who-line=""
      // A press picks without taking the focus from the search.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPress}
      className={cn(
        MENU_ITEM_CLASS,
        "fr:w-full fr:border-0 fr:text-left fr:text-text",
        // A picked line keeps its fill under the pointer; an unpicked one
        // lights on it.
        on && !held
          ? "fr:bg-fill-active"
          : cn("fr:bg-transparent", !held && "fr:hover:bg-fill-hover"),
        lit && "fr:ring-2 fr:ring-inset fr:ring-focus",
        disabled && "fr:cursor-wait fr:opacity-disabled",
        held && "fr:cursor-default fr:opacity-disabled",
      )}
    >
      <span aria-hidden="true" className="fr:flex fr:shrink-0">
        <WhoLead choice={choice} />
      </span>
      <span className="fr:min-w-0 fr:flex-1">
        <span
          className="fr:block fr:truncate"
          // Their name in their role's colour, as a chat row paints it
          // (`roleColorFor`, contrast-checked); plain without one.
          style={look?.color ? { color: look.color } : undefined}
        >
          {choice.name}
        </span>
        {detail ? (
          <span className="fr:block fr:truncate fr:text-meta fr:font-regular fr:text-text-muted">
            {detail}
          </span>
        ) : null}
      </span>
      <span
        aria-hidden="true"
        className="fr:grid fr:size-icon fr:shrink-0 fr:place-items-center fr:[&>svg]:size-icon-small"
      >
        {on ? <Symbol name="check" /> : null}
      </span>
    </button>
  );
}

const MARKS = {
  everyone: "everyone",
  tier: "tier",
  people: "people",
} as const;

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
  const mark = MARKS[whoChoiceSymbol(choice)];
  return (
    <Face name={choice.name} shape="thing" size="small">
      <span
        className="fr:grid fr:place-items-center fr:[&>svg]:size-icon-small"
        // A role's own colour, by its chip's rule, as the `@` list's role
        // rows wear it (#7614).
        style={choice.color ? { color: choice.color } : undefined}
      >
        <Symbol name={mark} />
      </span>
    </Face>
  );
}
