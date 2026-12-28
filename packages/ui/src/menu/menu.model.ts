import { size } from "@repo/theme/tokens";
import { menuOrder } from "@repo/validation";
import type { MenuRowSaid } from "../menu-row/menu-row.model";
import { BESIDE_GAP, besideTop, type Box } from "../popover/popover.model";

/**
 * One row of a menu, or the line between two groups. A thing's menu is written
 * once, as a list of these, and opens from its "..." and from a right click or
 * a long press alike, so neither is ever the only way in.
 *
 * How to write one: the actions done most come first; every row has a
 * symbol; rare rows come last, after a line; the destructive row is red, last
 * of all and confirmed by a dialog. Only what the person may do is listed:
 * nothing is greyed for lack of permission (R4Menus). `disabled` is for a row
 * that can't be done right now.
 */
export type MenuEntry = "separator" | MenuAction;

export type MenuAction = MenuRowSaid & {
  onSelect: () => void;
  /**
   * The name its presses are recorded under (#8313), when the label is
   * built at runtime. Fixed wording needs none (`press-name`).
   */
  track?: string;
  /**
   * The row opens a second, short list instead of doing something: the
   * chapters to switch to, the days a task can move to. On web it opens beside
   * the menu; in a narrow window and on the phone it takes the menu's place,
   * under a row that names it and leads back (#9039). `onSelect` is not called.
   */
  submenu?: readonly MenuEntry[];
  /**
   * On web: what it does puts the focus somewhere of its own, the message box,
   * a dialog, a picker. It runs once the menu has closed, and the focus
   * stays where it put it (#8755). Run while the menu is open, the menu
   * holds the focus and then takes it back to its button.
   */
  movesFocus?: boolean;
  /** On web: the address it opens, so its reads start as it is pointed at. */
  warms?: string;
};

/**
 * A menu's entries, already built, or built as the menu opens so a list of
 * closed rows doesn't build them all on every draw.
 */
export type MenuEntries = readonly MenuEntry[] | (() => readonly MenuEntry[]);

/** The list open at the end of `path`, and the rows on the way that are there. */
export function listAt<Entry extends MenuEntry>(
  entries: readonly Entry[],
  path: readonly string[],
) {
  let shown: readonly MenuEntry[] = entries;
  const open: MenuAction[] = [];
  for (const label of path) {
    const row = shown.find(
      (entry): entry is MenuAction =>
        entry !== "separator" && entry.label === label,
    );
    if (!row?.submenu) break;
    shown = row.submenu;
    open.push(row);
  }
  // Destructive rows last under a line, whatever order they came in: one list
  // draws in one order on web and on the phone (#6446, #6681).
  return { shown: menuOrder(shown), open };
}

/**
 * Where a menu opens: the point of the press, in window coordinates, and the
 * thing pressed when it could be measured. `held` when it was held down
 * rather than tapped: what is around it goes dark.
 */
export type MenuPoint = { x: number; y: number; thing?: Box; held?: boolean };

/** Whether the menu hangs from its point or stands on it. */
export type MenuSide = "below" | "above";

/**
 * Where the menu's top left corner goes: at the press, pulled back inside
 * the window's insets so no row is cut off. `above` stands it on the point
 * instead, for a control at the foot of the screen (the composer's plus),
 * so the menu opens upward over it and never under the keyboard. A menu for
 * a thing held opens under or over that thing, never on it, so what is about
 * to be hidden or deleted can still be read.
 */
export function menuPosition(
  at: MenuPoint,
  menu: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; bottom: number; side: number },
  side: MenuSide = "below",
): { left: number; top: number } {
  const left = Math.min(
    Math.max(at.x, inset.side),
    Math.max(inset.side, frame.width - inset.side - menu.width),
  );
  if (at.thing) {
    const floor = frame.height - inset.bottom;
    const over = side === "above";
    return {
      left,
      top: besideTop(at.thing, menu.height, inset.top, floor, over),
    };
  }
  const y = side === "above" ? at.y - menu.height : at.y;
  const top = Math.min(
    Math.max(y, inset.top),
    Math.max(inset.top, frame.height - inset.bottom - menu.height),
  );
  return { left, top };
}

/** How tall the longest list a row of it opens stands, about. */
export const longestStep = (entries: readonly MenuEntry[]): number =>
  Math.max(
    0,
    ...entries.map((entry) =>
      entry === "separator" || !entry.submenu
        ? 0
        : (entry.submenu.length + 1) * size.controlLarge,
    ),
  );

/** How few rows a thing's menu may show before it covers the thing. */
const FEWEST_ROWS = 5;

/**
 * How tall a menu stands beside its thing: no taller than there is room for
 * on its better side, so the thing's name stays in view and the last rows
 * scroll. A thing that leaves room for hardly any is covered.
 */
export function heightBeside(
  thing: Pick<Box, "y" | "height">,
  height: number,
  ceiling: number,
  floor: number,
): number {
  const room = Math.max(
    thing.y - BESIDE_GAP - ceiling,
    floor - (thing.y + thing.height + BESIDE_GAP),
  );
  return room < FEWEST_ROWS * size.controlLarge
    ? height
    : Math.min(height, room);
}
