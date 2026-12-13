import { meetingDueLabel } from "./meeting-copy";
import {
  MEETING_ACTION_ITEM_PEOPLE_MAX,
  MEETING_TELL_MESSAGE_MAX_LENGTH,
  MINUTES_MESSAGES_PER_POST_MAX,
  meetingTellIsReady,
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
 * The Tasks tab has three groups, in this order: To tell, the messages Post
 * sends from the viewer (#7531, as `MinutesMessagesService` sends them: never
 * to the viewer, at most `MINUTES_MESSAGES_PER_POST_MAX`, and one with nobody
 * picked yet becomes a task instead); Has someone, what becomes a task when
 * it posts; and Nobody named, what stays in the minutes.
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
  /** The phone's bar, over "Not posted yet". */
  barTitle: MINUTES_PAGE_EDITOR_COPY.draftShort,
  barLine: MINUTES_NOT_YET_COPY.notPosted,
  edit: "Edit",
  post: MINUTES_PAGE_EDITOR_COPY.post,
  posting: MINUTES_PAGE_EDITOR_COPY.posting,
  postedToast: "Minutes posted",
  /** The event's own Edit, moved to the ⋯ while the draft's Edit has the header. */
  editEvent: "Edit event",
  /** The Tasks tab's sections (R7Draft). */
  toTell: "To tell",
  /** After To tell's count. */
  sentWhenPosts: "Sent from you when it posts",
  /** Under a To tell row with nobody picked yet: what Post does with it. */
  taskUnlessPicked: "A task when it posts, unless you pick someone",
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
  /** A To tell row's recipient chip, while the draft left it open. */
  pickWhoToTell: "Pick who to tell",
  /** A conversation the reader's chat list doesn't have, or hasn't read yet. */
  aConversation: "A conversation",
  /** The recipient chip, for a screen reader, and its picker's title. */
  tellTo: (message: string) => `Who gets "${message}"`,
  tellPickerTitle: "Who to tell",
  /** A To tell row's ⋯ (spec/behavior/meetings.md § Messages sent at posting). */
  editMessage: "Edit message",
  makeTask: "Make it a task",
  message: "Message",
  saveMessage: "Save",
  cancelEdit: "Cancel",
  /** Save's reason to wait while the message is blank. */
  messageNeeded: "Write the message first",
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

/**
 * Whom a To tell item goes to: one member, one conversation, or nobody yet,
 * where the officer picks before Post.
 */
export type MinutesTellTo =
  | { kind: "member"; userId: string }
  | { kind: "channel"; channelId: string }
  | { kind: "open" };

/** One action item that only tells someone, on a draft's Tasks tab. */
export interface MinutesDraftTellRow {
  /** Its place in the draft's list, which edits change it by. */
  index: number;
  /** The message that is sent when the minutes post. */
  message: string;
  to: MinutesTellTo;
  /**
   * The member's name, or null: a conversation's name is read from the
   * chat by the screen, and an open one says Pick who to tell.
   */
  toLabel: string | null;
  /**
   * The row's line under its message, or null: an open one says it becomes
   * a task at Post unless someone is picked, since the post sends nothing
   * without a recipient.
   */
  note: string | null;
}

/**
 * A draft's Tasks tab: what Post sends as messages, what becomes a task at
 * Post, then what doesn't.
 */
export interface MinutesDraftTasks {
  /**
   * To tell: sent from the viewer as messages when it posts, before any task
   * is made. Only the items the post would send, plus those with nobody
   * picked yet (each saying it becomes a task unless someone is picked); a
   * tell to the viewer, or past the post's cap, is listed as a task.
   */
  tell: MinutesDraftTellRow[];
  /** Has someone: one member, several, or everyone invited. */
  named: MinutesDraftTaskRow[];
  /** Nobody named: in the minutes, not yet tasks. */
  nobody: MinutesDraftTaskRow[];
  /** Every action item with words, for the tab's count. */
  total: number;
}

/**
 * A draft's action items as the Tasks tab lays them out (R7Draft), each
 * group in the minutes' order: To tell, then those with someone named, then
 * those with nobody. To tell mirrors what the viewer's Post would send
 * (`MinutesMessagesService.sendPosted`): a tell to `viewerId` (the poster is
 * never sent their own news), one with a blank message, or one past
 * {@link MINUTES_MESSAGES_PER_POST_MAX} is grouped as a task like any item.
 * One with nobody picked yet stays under To tell, saying it becomes a task
 * at Post unless someone is picked. A row still being typed in the editor
 * (no words yet) is left out.
 */
export function minutesDraftTasksOf(
  items: readonly MeetingActionItem[],
  nameOf: (userId: string) => string,
  viewerId: string | null,
  now: Date = new Date(),
): MinutesDraftTasks {
  const tell: MinutesDraftTellRow[] = [];
  let sending = 0;
  const rows = items.flatMap((item, index): MinutesDraftTaskRow[] => {
    const title = item.text.trim();
    if (!title) return [];
    const to = item.tell ? minutesTellToOf(item.tell) : null;
    const open = to?.kind === "open" && !!item.tell?.message.trim();
    const sends =
      meetingTellIsReady(item.tell) &&
      !(viewerId && item.tell.to_user_id === viewerId) &&
      sending < MINUTES_MESSAGES_PER_POST_MAX;
    if (item.tell && to && (open || sends)) {
      if (sends) sending += 1;
      tell.push({
        index,
        message: item.tell.message,
        to,
        toLabel: to.kind === "member" ? nameOf(to.userId) : null,
        note: open ? MINUTES_DRAFT_COPY.taskUnlessPicked : null,
      });
      return [];
    }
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
    tell,
    named: rows.filter((row) => row.who.kind !== "nobody"),
    nobody: rows.filter((row) => row.who.kind === "nobody"),
    total: tell.length + rows.length,
  };
}

/** Whom an item's message goes to, read from its `tell`. */
export function minutesTellToOf(
  tell: NonNullable<MeetingActionItem["tell"]>,
): MinutesTellTo {
  if (tell.to_user_id) return { kind: "member", userId: tell.to_user_id };
  if (tell.to_channel_id) {
    return { kind: "channel", channelId: tell.to_channel_id };
  }
  return { kind: "open" };
}

/**
 * The item sent to whoever was picked: a member gets a direct message, a
 * conversation the officer's post. Both fields are sent, so no old answer
 * stays beside the new one. An item that tells nobody is left as it is.
 */
export function withTellRecipient<T extends MeetingActionItem>(
  item: T,
  to: { userId: string } | { channelId: string },
): T {
  if (!item.tell) return item;
  return {
    ...item,
    tell: {
      ...item.tell,
      to_user_id: "userId" in to ? to.userId : null,
      to_channel_id: "channelId" in to ? to.channelId : null,
    },
  };
}

/**
 * The item with its message reworded. A blank message is not one the save
 * would take, so it leaves the item as it was; a long one is cut to the
 * most a message may hold.
 */
export function withTellMessage<T extends MeetingActionItem>(
  item: T,
  message: string,
): T {
  const words = message.trim().slice(0, MEETING_TELL_MESSAGE_MAX_LENGTH);
  if (!item.tell || !words) return item;
  return { ...item, tell: { ...item.tell, message: words } };
}

/**
 * Make it a task: the item stops telling anyone and, as any other item,
 * becomes a task for whoever it names when it posts. `null`, not left out,
 * so the save clears the stored message (a save without the field keeps
 * it).
 */
export function withoutTell<T extends MeetingActionItem>(item: T): T {
  return { ...item, tell: null };
}
