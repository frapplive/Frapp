import { ACTIVITY_CARD_KEYS, type ActivityCardKey } from "@repo/validation";

/**
 * How a member's Activity cards were arranged (#5520). The saved layout was
 * taken out on 2026-12-18 (#8258); what is left here is only what the legacy
 * Edit Activity screens still import, and goes with them.
 */

/**
 * Cards a member may move but not hide. To do is the list the week ring's
 * lines narrow; hidden, they would act on nothing.
 */
const ACTIVITY_UNHIDEABLE_CARDS: readonly ActivityCardKey[] = ["todo"];

/** Whether a member may hide this card. */
export function canHideActivityCard(key: ActivityCardKey): boolean {
  return !ACTIVITY_UNHIDEABLE_CARDS.includes(key);
}

/** Which default a member starts from. */
export type ActivityCardRole = "officer" | "member";

/** The cards in the order the page draws them, and the ones the member hid. */
export type ActivityCardArrangement = {
  shown: ActivityCardKey[];
  hidden: ActivityCardKey[];
};

/**
 * The default order for each role. Since #5779 (Paul's direction A,
 * 2026-11-20) both start the same: the Frapp card, the member's own To do,
 * then Running, which an officer's approvals lead. Every card is listed,
 * since a card with nothing in it draws nothing: a member with nothing
 * running never sees an empty Running.
 */
const ACTIVITY_DEFAULT_CARD_ORDER: Record<
  ActivityCardRole,
  readonly ActivityCardKey[]
> = {
  officer: ["nudge", "todo", "running"],
  member: ["nudge", "todo", "running"],
};

/** Move a shown card one place up or down. Off the end is no change. */
export function moveActivityCard(
  arrangement: ActivityCardArrangement,
  key: ActivityCardKey,
  direction: -1 | 1,
): ActivityCardArrangement {
  const shown = [...arrangement.shown];
  const at = shown.indexOf(key);
  const to = at + direction;
  if (at < 0 || to < 0 || to >= shown.length) return arrangement;
  [shown[at], shown[to]] = [shown[to]!, shown[at]!];
  return { shown, hidden: arrangement.hidden };
}

/** Hide a shown card. Hidden cards are listed most recently hidden first. */
export function hideActivityCard(
  arrangement: ActivityCardArrangement,
  key: ActivityCardKey,
): ActivityCardArrangement {
  if (!arrangement.shown.includes(key) || !canHideActivityCard(key)) {
    return arrangement;
  }
  return {
    shown: arrangement.shown.filter((k) => k !== key),
    hidden: [key, ...arrangement.hidden.filter((k) => k !== key)],
  };
}

/** Bring a hidden card back, where the role's default puts it. */
export function showActivityCard(
  arrangement: ActivityCardArrangement,
  key: ActivityCardKey,
  role: ActivityCardRole,
): ActivityCardArrangement {
  if (!arrangement.hidden.includes(key)) return arrangement;
  const shown = [...arrangement.shown];
  insertAtDefault(shown, key, ACTIVITY_DEFAULT_CARD_ORDER[role]);
  return { shown, hidden: arrangement.hidden.filter((k) => k !== key) };
}

function insertAtDefault(
  shown: ActivityCardKey[],
  key: ActivityCardKey,
  defaults: readonly ActivityCardKey[],
): void {
  const order = defaults.includes(key) ? defaults : ACTIVITY_CARD_KEYS;
  const before = order.slice(0, order.indexOf(key)).reverse();
  const anchor = before.find((k) => shown.includes(k));
  shown.splice(anchor === undefined ? 0 : shown.indexOf(anchor) + 1, 0, key);
}

/**
 * Each card's name and what it holds, as Edit Activity lists them on both
 * apps. The names are the page's own section names.
 */
export const ACTIVITY_CARD_COPY: Record<
  ActivityCardKey,
  { name: string; detail: string }
> = {
  nudge: { name: "Frapp card", detail: "The one thing worth doing next" },
  todo: {
    name: "To do",
    detail: "Your events, tasks, polls and reminders, by day",
  },
  running: {
    name: "Running",
    detail: "What waits for your OK, and what you assigned, made or posted",
  },
};

/** The Now card's line in Edit Activity: always first, never hidden. */
export const ACTIVITY_NOW_CARD_COPY = {
  name: "Now",
  detail: "The event on right now. Always first.",
};
