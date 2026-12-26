import {
  MEETING_ACTION_ITEM_PEOPLE_MAX,
  MEETING_TELL_MESSAGE_MAX_LENGTH,
  MINUTES_MESSAGES_PER_POST_MAX,
  meetingTellIsReady,
  type MeetingActionItem,
} from "./meetings";
import { TASK_AUDIENCE_COPY } from "./task-audience";

/**
 * A draft's action items (`spec/behavior/meetings.md` § Tasks made at
 * posting): who each is for and its day, set where the minutes are written,
 * before Post minutes makes a task of every one with a name. Web and the
 * phone draw what this answers, in its order and its words.
 *
 * They are written in two lists: To tell, the messages Post sends from the
 * viewer (#7531, as `MinutesMessagesService` sends them: never to the viewer,
 * at most `MINUTES_MESSAGES_PER_POST_MAX`, and one with nobody picked yet
 * becomes a task instead); and Tasks, each of which becomes a task when
 * somebody is named and otherwise stays in the minutes.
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

/** The words of a draft's action items, the same on web and the phone. */
export const MINUTES_DRAFT_COPY = {
  toTell: "To tell",
  /** Beside Tasks while any has nobody, who would never hear of it. */
  needSomeone: (count: number) =>
    count === 1 ? "1 needs someone" : `${count} need someone`,
  addSomeone: "Add someone",
  addDate: "Add a date",
  everyoneInvited: "Everyone invited",
  /** The who chip's finder, for a screen reader. */
  who: (title: string) => `Who ${title} is for`,
  due: (title: string) => `When ${title} is due`,
  more: (title: string) => `More for ${title}`,
  remove: "Remove",
  removeDate: "Remove date",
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

/** One action item as it is written. */
export interface MinutesDraftTaskRow {
  /** Its place in the draft's list, which edits change it by. */
  index: number;
  /** Its words as typed; empty for a card just added. */
  title: string;
  who: ActionItemWho;
  /** The chip's words, or null for Add someone. */
  whoLabel: string | null;
  /** `YYYY-MM-DD`, or null for Add a date. */
  due: string | null;
}

/**
 * Whom a To tell item goes to: one member, one conversation, or nobody yet,
 * where the officer picks before Post.
 */
export type MinutesTellTo =
  | { kind: "member"; userId: string }
  | { kind: "channel"; channelId: string }
  | { kind: "open" };

/** One action item that only tells someone, as it is written. */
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
}

/** A draft's action items: what Post sends as messages, then its tasks. */
export interface MinutesDraftTasks {
  /**
   * To tell: sent from the viewer as messages when it posts, before any task
   * is made. Only the items the post would send, plus those with nobody
   * picked yet (each saying it becomes a task unless someone is picked); a
   * tell to the viewer, or past the post's cap, is listed as a task.
   */
  tell: MinutesDraftTellRow[];
  /** Every other one, blank cards included, in the minutes' order. */
  tasks: MinutesDraftTaskRow[];
  /** How many with words have nobody yet, of each. */
  waiting: { tell: number; tasks: number };
}

/**
 * A draft's action items as they are written, each list in the minutes'
 * order. To tell mirrors what the viewer's Post would send
 * (`MinutesMessagesService.sendPosted`): a tell to `viewerId` (the poster is
 * never sent their own news), one with a blank message, or one past
 * {@link MINUTES_MESSAGES_PER_POST_MAX} is a task like any item. One with
 * nobody picked yet stays under To tell, saying it becomes a task at Post
 * unless someone is picked.
 */
export function minutesDraftTasksOf(
  items: readonly MeetingActionItem[],
  nameOf: (userId: string) => string,
  viewerId: string | null,
): MinutesDraftTasks {
  const tell: MinutesDraftTellRow[] = [];
  let sending = 0;
  const tasks = items.flatMap((item, index): MinutesDraftTaskRow[] => {
    const to =
      item.tell && item.text.trim() ? minutesTellToOf(item.tell) : null;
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
      });
      return [];
    }
    const who = actionItemWhoOf(item);
    return [
      {
        index,
        title: item.text,
        who,
        whoLabel: actionItemWhoLabel(who, nameOf),
        due: item.due_date ?? null,
      },
    ];
  });
  return {
    tell,
    tasks,
    waiting: {
      tell: tell.filter(({ to }) => to.kind === "open").length,
      tasks: tasks.filter(
        ({ title, who }) => title.trim() && who.kind === "nobody",
      ).length,
    },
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
