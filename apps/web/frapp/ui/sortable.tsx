"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { settingMark } from "@repo/hooks/settings-search";
import { useAddLine } from "@repo/hooks/use-add-line";
import { moreLabel } from "@repo/validation";
import { cn } from "./cn";
import { FOCUS_CLASS, REACH_CLASS } from "./focus";
import { ContextMenu, MoreMenu, type MenuEntry } from "./menu";
import { useSortableList } from "./sortable-list";
import { S } from "./symbol";

/**
 * A list a person puts in order (cutover 3B9, #7283; R15Meetings' agenda):
 * rows in a group, each with a grip to drag it by, the rows it passes
 * sliding out of its way, as Notion's, Linear's and Apple Reminders' lists
 * reorder. The grip is also the keyboard's way in: focused, the up and down
 * arrows move its row, and Ctrl or ⌘ with `]` and `[` nest it under the row
 * above and bring it back out, Google Docs' outline keys. Each move is said
 * to a screen reader ("Spring housing forms, 2 of 4").
 *
 * A row's title wraps rather than truncating, since what is ordered is read
 * whole (an agenda item, a stage), and its meta line says where it came
 * from. A row's menu is its "..." at the trailing edge, shown under the
 * pointer and on focus, and a right click.
 *
 * The phone's `Sortable` (`apps/mobile/frapp/ui/sortable.tsx`) is the same
 * component under the same name. The drag's arithmetic is
 * `useSortableList` (`sortable-list.ts`).
 */
export interface SortableRow {
  /** Stable across moves: the row's thing's id. */
  key: string;
  /** The row's name for its grip and its moves: its words. */
  label: string;
  title: ReactNode;
  /** One line under the title. */
  meta?: ReactNode;
  /** Before the title: a checkbox, a marker, a chip. */
  lead?: ReactNode;
  /** 1 is a sub-item, one step in under the row above. */
  depth?: 0 | 1;
  /** Done or put off: grey, and struck through when `struck`. */
  quiet?: boolean;
  struck?: boolean;
  /** The name of a thing, in a list row's own weight: a stage, not a line of text. */
  strong?: boolean;
  /** The row's menu, by its "..." and a right click. */
  menu?: readonly MenuEntry[];
  /** At the trailing edge: the one action done most (Suggested's Add). */
  trailing?: ReactNode;
  /** Stays where it is, with no grip, among rows that move. */
  fixed?: boolean;
  /**
   * The one-place moves its arrow keys make, for a list whose rows move only
   * among some of the others; without it, all but past the ends.
   */
  steps?: { up: boolean; down: boolean };
  /** Ctrl/⌘ `]` on its grip; left out where it can't be nested. Answers what to say. */
  onIndent?: () => string | null;
  /** Ctrl/⌘ `[` on its grip. Answers what to say. */
  onOutdent?: () => string | null;
}

const ROW_CLASS =
  "fr:group fr:relative fr:flex fr:min-h-row fr:items-center fr:gap-2 fr:border-t fr:border-line fr:bg-raised fr:py-2 fr:pr-control-inset fr:first:border-t-0";

/** A row being dragged: lifted over the others (shared with the chat rail's drag). */
export const HELD_ROW_CLASS = "fr:z-sticky fr:bg-held fr:shadow-float";
/** A row making room for one dragged past it. */
export const SLIDING_ROW_CLASS =
  "fr:transition-transform fr:duration-micro fr:motion-reduce:transition-none";
/** A drag grip's look; each list places it. */
export const GRIP_CLASS =
  "fr:grid fr:w-6 fr:cursor-grab fr:touch-none fr:place-items-center fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:text-text-faint fr:hover:text-text-muted fr:active:cursor-grabbing fr:disabled:cursor-default";

export function Sortable({
  label,
  rows,
  movable,
  waiting = false,
  gripSpace = movable,
  onMove,
  onStep,
  children,
}: {
  /** The list's name, for a screen reader: "Agenda items". */
  label: string;
  rows: readonly SortableRow[];
  /** Draw the grips: the person may reorder this list. */
  movable: boolean;
  /** The grips and menus show but wait (a write is out). */
  waiting?: boolean;
  /**
   * Keep the grip's room on rows that have none, so a list that can't move
   * lines up with one beside it that can.
   */
  gripSpace?: boolean;
  /**
   * A drop: the row at `from` onto `to`'s place. A list that may put it
   * elsewhere answers what to say; otherwise it says where `to` is.
   */
  onMove: (from: number, to: number) => string | void;
  /**
   * The arrow keys, in place of a one-place move: for a list whose rows
   * move in groups (a parent with its sub-items). Answers what to say.
   */
  onStep?: (index: number, direction: "up" | "down") => string | null;
  /** After the rows, inside the group: its `AddLine`. */
  children?: ReactNode;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const sortable = useSortableList({
    count: rows.length,
    disabled: waiting || !movable,
    onMove: (from, to) => {
      setSaid(onMove(from, to) ?? "");
    },
  });
  const refocus = useRefocusGrip(group);
  if (rows.length === 0 && !children) return null;

  function gripKeys(
    event: KeyboardEvent<HTMLButtonElement>,
    row: SortableRow,
    index: number,
    fallback: (event: KeyboardEvent<HTMLElement>) => void,
  ) {
    if (waiting) return;
    const way =
      event.key === "ArrowUp"
        ? "up"
        : event.key === "ArrowDown"
          ? "down"
          : null;
    // Nowhere to go: the caret stays on this row's grip.
    if (way && row.steps && !row.steps[way]) return event.preventDefault();
    if (way && onStep) {
      event.preventDefault();
      const words = onStep(index, way);
      if (words) setSaid(words);
      refocus(row.key);
      return;
    }
    const chord = event.ctrlKey || event.metaKey;
    const nest =
      chord && event.key === "]"
        ? row.onIndent
        : chord && event.key === "["
          ? row.onOutdent
          : undefined;
    if (nest) {
      event.preventDefault();
      const words = nest();
      if (words) setSaid(words);
      refocus(row.key);
      return;
    }
    fallback(event);
  }

  return (
    <>
      <div
        ref={group}
        role="list"
        aria-label={label}
        className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
      >
        {rows.map((row, index) => {
          const handle = sortable.handleProps(index, row.label);
          const dragging = sortable.dragging === index;
          const body = (
            <div
              key={row.key}
              role="listitem"
              ref={sortable.rowRef(index)}
              style={sortable.rowStyle(index)}
              className={cn(
                ROW_CLASS,
                !gripSpace && "fr:pl-control-inset",
                dragging ? HELD_ROW_CLASS : SLIDING_ROW_CLASS,
              )}
            >
              {movable && !row.fixed ? (
                <button
                  type="button"
                  {...handle}
                  data-sortable-grip={row.key}
                  onKeyDown={(event) =>
                    gripKeys(event, row, index, handle.onKeyDown)
                  }
                  className={cn(
                    "fr:ml-1 fr:h-control fr:shrink-0",
                    GRIP_CLASS,
                    FOCUS_CLASS,
                    REACH_CLASS,
                  )}
                >
                  <S.grip aria-hidden="true" className="fr:size-icon-small" />
                </button>
              ) : gripSpace ? (
                <span
                  aria-hidden="true"
                  className="fr:ml-1 fr:w-6 fr:shrink-0"
                />
              ) : null}
              <div
                className={cn(
                  "fr:flex fr:min-w-0 fr:flex-1 fr:items-start fr:gap-3",
                  row.depth === 1 && "fr:pl-7",
                )}
              >
                {row.lead ? (
                  <div className="fr:flex fr:min-h-6 fr:shrink-0 fr:items-center">
                    {row.lead}
                  </div>
                ) : null}
                <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:justify-center fr:self-stretch">
                  <div
                    className={cn(
                      "fr:text-body fr:break-words",
                      row.quiet ? "fr:text-text-muted" : "fr:text-text",
                      row.struck && "fr:line-through",
                      row.strong && "fr:font-semibold",
                    )}
                  >
                    {row.title}
                  </div>
                  {row.meta ? (
                    <div className="fr:text-meta fr:text-text-muted">
                      {row.meta}
                    </div>
                  ) : null}
                </div>
              </div>
              {row.trailing ? (
                <div className="fr:flex fr:shrink-0 fr:items-center fr:gap-1">
                  {row.trailing}
                </div>
              ) : null}
              {row.menu && row.menu.length > 0 ? (
                <RowMore label={row.label} entries={row.menu} />
              ) : null}
            </div>
          );
          return row.menu && row.menu.length > 0 && !waiting ? (
            <ContextMenu
              key={row.key}
              entries={row.menu}
              label={moreLabel(row.label)}
            >
              {body}
            </ContextMenu>
          ) : (
            body
          );
        })}
        {children}
      </div>
      {movable ? (
        <p aria-live="polite" className="fr:sr-only">
          {said || sortable.announcement}
        </p>
      ) : null}
    </>
  );
}

/**
 * A row's "...": shown under the pointer, on focus, while its menu is open,
 * and always for a finger, which has no hover (as the board's row draws its
 * one action only on the row under the pointer).
 */
function RowMore({
  label,
  entries,
}: {
  label: string;
  entries: readonly MenuEntry[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className={cn(
        "fr:shrink-0 fr:transition-opacity fr:duration-micro",
        open
          ? "fr:opacity-shown"
          : "fr:opacity-hidden fr:group-hover:opacity-shown fr:focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown",
      )}
    >
      <MoreMenu
        size="small"
        label={moreLabel(label)}
        entries={entries}
        onOpenChange={setOpen}
      />
    </div>
  );
}

/**
 * Puts the focus back on a moved row's grip once the list has redrawn, by
 * its key: a group of rows may have moved past several, and React may have
 * put the row's node back, which blurs it. One frame at a time, dropped on
 * unmount, so a move just before the list goes can't pull the focus onto
 * whatever is drawn next.
 */
function useRefocusGrip(
  group: RefObject<HTMLDivElement | null>,
): (key: string) => void {
  const frame = useRef(0);
  useEffect(() => {
    const pending = frame;
    return () => cancelAnimationFrame(pending.current);
  }, []);
  return useCallback(
    (key: string) => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => {
        for (const grip of group.current?.querySelectorAll<HTMLElement>(
          "[data-sortable-grip]",
        ) ?? []) {
          if (grip.dataset.sortableGrip === key) grip.focus();
        }
      });
    },
    [group],
  );
}

/**
 * The list's last row: a plus and a line to type a new row into (R15Meetings'
 * "Add an item", 15Five's "Add another talking point"). Enter adds and keeps
 * the caret here for the next one, as a checklist in Notion or Reminders
 * does: no Add button to aim for between rows. A line that isn't taken
 * (`onAdd` answers false, or its save fails) stays in the field.
 */
export function AddLine({
  label,
  placeholder,
  maxLength,
  disabled = false,
  autoFocus = false,
  gripSpace = false,
  setting,
  onAdd,
}: {
  /** What the field is for, for a screen reader: "Add an agenda item". */
  label: string;
  /** The row's words: "Add an item". */
  placeholder: string;
  maxLength?: number;
  disabled?: boolean;
  /** Opened by a press that asked to add one: the caret goes to it. */
  autoFocus?: boolean;
  /** Line the plus up under the titles of a list with grips. */
  gripSpace?: boolean;
  /** The Settings entry it draws, as a row's (`settingMark`). */
  setting?: string;
  /** Whether it was taken: a promise for one that waits on the save. */
  onAdd: (text: string) => boolean | Promise<boolean>;
}) {
  const id = useId();
  const { value, setValue, submit } = useAddLine(onAdd);
  return (
    <form
      {...(setting ? settingMark(setting) : null)}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className={cn(
        "fr:flex fr:min-h-row fr:items-center fr:gap-3 fr:border-t fr:border-line fr:pr-control-inset fr:first:border-t-0",
        gripSpace ? "fr:pl-8" : "fr:pl-control-inset",
      )}
    >
      <label htmlFor={id} className="fr:sr-only">
        {label}
      </label>
      <S.plus
        aria-hidden="true"
        className="fr:size-icon-small fr:shrink-0 fr:text-text-muted"
      />
      <input
        id={id}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        disabled={disabled}
        placeholder={placeholder}
        maxLength={maxLength}
        enterKeyHint="done"
        autoComplete="off"
        className="fr:h-control fr:w-full fr:min-w-0 fr:border-0 fr:border-b fr:border-transparent fr:bg-transparent fr:p-0 fr:font-sans fr:text-body fr:text-text fr:caret-accent-text fr:outline-none fr:placeholder:text-text-muted fr:focus:border-accent-text fr:disabled:opacity-disabled"
      />
    </form>
  );
}
