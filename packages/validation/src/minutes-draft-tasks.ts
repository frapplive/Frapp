import { meetingDueLabel } from "./meeting-copy";
import {
  MEETING_ACTION_ITEM_PEOPLE_MAX,
  type MeetingActionItem,
} from "./meetings";
import {
  MINUTES_NOT_YET_COPY,
  MINUTES_PAGE_EDITOR_COPY,
} from "./minutes-not-yet";
import { TASK_AUDIENCE_COPY } from "./task-audience";

/**
 * A draft's action items in the new look (cutover 3B7, #7289; R7Draft,
 * R7Phones 8, `spec/behavior/meetings.md` § Tasks made at posting): who each
 * is for and its day, set on the draft's Tasks tab and in the one-page
 * editor before Post minutes, so "Lines with a name become tasks when it
 * posts". Web and the phone draw what this answers, in its order and its
 * words.
 *
 * An action item is for one of: one member (`owner_user_id`), several named
 * members (`assignee_ids`, two to 25), everyone the meeting invites
 * (`audience: "invited"`), or nobody. A pick here always sends all three
 * fields, so the server never reads two answers at once.
 */

/** Who an action item is for, as the chips hold it. */
export type ActionItemWho =
  | { kind: "nobody" }
  | { kind: "people"; userIds: string[] }
  | { kind: "invited" };

/** The finder's own line for everyone the meeting invites. */
export const ACTION_ITEM_INVITED_ID = "invited";

/** The draft's words, the same on web and the phone. */
export const MINUTES_DRAFT_COPY = {
  /** The head's chip (R7Draft), the same words as the event page's row. */
  badge: MINUTES_NOT_YET_COPY.draftRow,
  /** The phone's bar, over "Only you can see it". */
  barTitle: MINUTES_PAGE_EDITOR_COPY.draftShort,
  barLine: "Only you can see it",
  edit: "Edit",
  post: MINUTES_PAGE_EDITOR_COPY.post,
  posting: MINUTES_PAGE_EDITOR_COPY.posting,
  postedToast: "Minutes posted",
  /** The event's own Edit, moved to the ⋯ while the draft's Edit has the header. */
  editEvent: "Edit event",
  /** The Tasks tab's sections (R7Draft). */
  hasSomeone: "Has someone",
  nobodyNamed: "Nobody named",
  /** After Nobody named's count. */
  notYetTasks: "In the minutes, not yet tasks",
  addSomeone: "Add someone",
  addDate: "Add a date",
  everyoneInvited: "Everyone invited",
  /** The who chip's finder, for a screen reader. */
  who: (title: string) => `Who ${title} is for`,
  due: (title: string) => `When ${title} is due`,
  more: (title: string) => `More for ${title}`,
  remove: "Remove",
  /** A draft with no action items yet. */
  none: "These minutes have no action items yet. Add them with Edit.",
} as const;

/** Each id once, blanks dropped, in the order given. */
function distinct(ids: readonly string[]): string[] {
  return [...new Set(ids.filter(Boolean))];
}

/** Who an action item names, read from its fields. */
export function actionItemWhoOf(
  item: Pick<MeetingActionItem, "owner_user_id" | "assignee_ids" | "audience">,
): ActionItemWho {
  if (item.audience === "invited") return { kind: "invited" };
  const several = distinct(item.assignee_ids ?? []);
  if (several.length > 0) return { kind: "people", userIds: several };
  if (item.owner_user_id) {
    return { kind: "people", userIds: [item.owner_user_id] };
  }
  return { kind: "nobody" };
}

/**
 * The item with `who` on it: one member is the owner, two or more are
 * `assignee_ids` (at most {@link MEETING_ACTION_ITEM_PEOPLE_MAX}), everyone
 * invited is the audience. Every who-field is sent, so no old answer stays
 * beside the new one.
 */
export function withActionItemWho<T extends MeetingActionItem>(
  item: T,
  who: ActionItemWho,
): T {
  const nobody = { owner_user_id: null, assignee_ids: null, audience: null };
  if (who.kind === "invited")
    return { ...item, ...nobody, audience: "invited" };
  const ids = who.kind === "people" ? distinct(who.userIds) : [];
  if (ids.length === 0) return { ...item, ...nobody };
  if (ids.length === 1) return { ...item, ...nobody, owner_user_id: ids[0]! };
  return {
    ...item,
    ...nobody,
    assignee_ids: ids.slice(0, MEETING_ACTION_ITEM_PEOPLE_MAX),
  };
}

/**
 * A line of the finder ticked or unticked: everyone invited stands alone, so
 * ticking it drops the people, and ticking a person drops everyone invited.
 */
export function toggleActionItemWho(
  who: ActionItemWho,
  choice: { kind: "invited" } | { kind: "person"; userId: string },
  on: boolean,
): ActionItemWho {
  if (choice.kind === "invited") {
    return on ? { kind: "invited" } : { kind: "nobody" };
  }
  const now = who.kind === "people" ? who.userIds : [];
  const next = on
    ? now.includes(choice.userId)
      ? now
      : [...now, choice.userId]
    : now.filter((id) => id !== choice.userId);
  if (next.length > MEETING_ACTION_ITEM_PEOPLE_MAX) return who;
  return next.length > 0
    ? { kind: "people", userIds: next }
    : { kind: "nobody" };
}

/** Whether the finder shows a line ticked. */
export function actionItemWhoHas(
  who: ActionItemWho,
  choice: { kind: "invited" } | { kind: "person"; userId: string },
): boolean {
  return choice.kind === "invited"
    ? who.kind === "invited"
    : who.kind === "people" && who.userIds.includes(choice.userId);
}

/**
 * The who chip's words: "Tess Vaughn", "Tess Vaughn and Sam Whitlock",
 * "Everyone invited"; null for nobody, where the chip says Add someone.
 */
export function actionItemWhoLabel(
  who: ActionItemWho,
  nameOf: (userId: string) => string,
): string | null {
  if (who.kind === "invited") return MINUTES_DRAFT_COPY.everyoneInvited;
  if (who.kind === "nobody") return null;
  return TASK_AUDIENCE_COPY.peopleNames(who.userIds.map(nameOf));
}

/** One action item on a draft's Tasks tab. */
export interface MinutesDraftTaskRow {
  /** Its place in the draft's list, which edits change it by. */
  index: number;
  title: string;
  who: ActionItemWho;
  /** The chip's words, or null for Add someone. */
  whoLabel: string | null;
  /** `YYYY-MM-DD`, or null for Add a date. */
  due: string | null;
  dueLabel: string | null;
}

/** A draft's Tasks tab: what becomes a task at Post, then what doesn't. */
export interface MinutesDraftTasks {
  /** Has someone: one member, several, or everyone invited. */
  named: MinutesDraftTaskRow[];
  /** Nobody named: in the minutes, not yet tasks. */
  nobody: MinutesDraftTaskRow[];
  /** Every action item with words, for the tab's count. */
  total: number;
}

/**
 * A draft's action items as the Tasks tab lays them out (R7Draft): those
 * with someone named, then those with nobody, each in the minutes' order.
 * A row still being typed in the editor (no words yet) is left out.
 */
export function minutesDraftTasksOf(
  items: readonly MeetingActionItem[],
  nameOf: (userId: string) => string,
  now: Date = new Date(),
): MinutesDraftTasks {
  const rows = items.flatMap((item, index): MinutesDraftTaskRow[] => {
    const title = item.text.trim();
    if (!title) return [];
    const who = actionItemWhoOf(item);
    return [
      {
        index,
        title,
        who,
        whoLabel: actionItemWhoLabel(who, nameOf),
        due: item.due_date ?? null,
        dueLabel: item.due_date ? meetingDueLabel(item.due_date, now) : null,
      },
    ];
  });
  return {
    named: rows.filter((row) => row.who.kind !== "nobody"),
    nobody: rows.filter((row) => row.who.kind === "nobody"),
    total: rows.length,
  };
}
