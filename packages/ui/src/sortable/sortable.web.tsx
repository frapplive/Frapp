"use client";

import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { moreLabel } from "@repo/validation";
import {
  GRIP_CLASS,
  HELD_ROW_CLASS,
  SLIDING_ROW_CLASS,
  useDragList,
} from "../drag-list/drag-list.web";
import { FOCUS_CLASS, REACH_CLASS } from "../focus/focus.web";
import { Group } from "../group/group.web";
import { webLook } from "../look/web";
import { ContextMenu, type MenuEntry, MoreMenu } from "../menu/menu.web";
import { Symbol } from "../symbol/symbol.web";
import type { SortableLook } from "./sortable.look";
import {
  sortablePicks,
  type SortableProps,
  type SortableRowSaid,
} from "./sortable.model";

const uiClass = webLook<SortableLook>("sortable");

export type SortableRow = SortableRowSaid & {
  /** One line under the title. */
  meta?: ReactNode;
  /** Ctrl/⌘ `]` on its grip; left out where it can't be nested. Answers what to say. */
  onIndent?: () => string | null;
  /** Ctrl/⌘ `[` on its grip. Answers what to say. */
  onOutdent?: () => string | null;
};

/**
 * A list a person puts in order. The grip is also the keyboard's way in:
 * focused, the up and down arrows move its row, and Ctrl or ⌘ with `]` and
 * `[` nest it under the row above and bring it back out. Each move is said to
 * a screen reader.
 *
 * A row's title wraps, since what is ordered is read whole. Its menu is its
 * "...", shown under the pointer and on focus, and a right click.
 */
export function Sortable({
  label,
  rows,
  movable,
  waiting = false,
  gripSpace = movable,
  onMove,
  onStep,
  children,
}: SortableProps<SortableRow> & {
  /**
   * Keep the grip's room on rows that have none, so a list that can't move
   * lines up with one beside it that can.
   */
  gripSpace?: boolean;
}) {
  const group = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const drag = useDragList({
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
      <Group ref={group} aria-label={label}>
        {rows.map((row, index) => {
          const handle = drag.handleProps(index, row.label);
          const menu = row.menu?.length ? row.menu : null;
          const ends = Boolean(row.trailing || menu);
          const picks = sortablePicks(row, { first: !gripSpace, last: !ends });
          const placeClass =
            drag.dragging === index ? HELD_ROW_CLASS : SLIDING_ROW_CLASS;
          const body = (
            <div
              key={row.key}
              role="listitem"
              ref={drag.rowRef(index)}
              style={drag.rowStyle(index)}
              className={uiClass(
                "row",
                {},
                `fr:group fr:relative fr:border-t fr:border-line fr:first:border-t-0 ${placeClass}`,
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
                  className={uiClass(
                    "grip",
                    {},
                    `fr:ml-1 ${GRIP_CLASS} ${FOCUS_CLASS} ${REACH_CLASS}`,
                  )}
                >
                  <Symbol name="grip" size="small" />
                </button>
              ) : gripSpace ? (
                <span
                  aria-hidden="true"
                  className={uiClass("grip", {}, "fr:ml-1")}
                />
              ) : null}
              {row.depth === 1 ? <span className={uiClass("step")} /> : null}
              <div className={uiClass("main", picks.main)}>
                {row.lead ? (
                  <div className={uiClass("lead")}>{row.lead}</div>
                ) : null}
                <div className={uiClass("words")}>
                  <div
                    className={uiClass("title", picks.title, "fr:break-words")}
                  >
                    {row.titleControl ?? row.title}
                  </div>
                  {row.meta ? (
                    <div className={uiClass("meta")}>{row.meta}</div>
                  ) : null}
                </div>
              </div>
              {ends ? (
                <div className={uiClass("end")}>
                  {row.trailing}
                  {menu ? <RowMore label={row.label} entries={menu} /> : null}
                </div>
              ) : null}
            </div>
          );
          return menu && !waiting ? (
            <ContextMenu
              key={row.key}
              entries={menu}
              label={moreLabel(row.label)}
            >
              {body}
            </ContextMenu>
          ) : (
            body
          );
        })}
        {children}
      </Group>
      {movable ? (
        <p aria-live="polite" className="fr:sr-only">
          {said || drag.announcement}
        </p>
      ) : null}
    </>
  );
}

/**
 * A row's "...": shown under the pointer, on focus, while its menu is open,
 * and always for a finger, which has no hover.
 */
function RowMore({
  label,
  entries,
}: {
  label: string;
  entries: readonly MenuEntry[];
}) {
  const [open, setOpen] = useState(false);
  const shownClass = open
    ? "fr:opacity-shown"
    : "fr:opacity-hidden fr:group-hover:opacity-shown fr:focus-visible-within:opacity-shown fr:pointer-coarse:opacity-shown";
  return (
    <div
      className={`fr:shrink-0 fr:transition-opacity fr:duration-micro ${shownClass}`}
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
