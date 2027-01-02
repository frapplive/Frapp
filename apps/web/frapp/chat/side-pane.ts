"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import {
  CHAT_CHANNEL_PARAM,
  CHAT_MESSAGE_PARAM,
  CHAT_THREAD_PARAM,
} from "@/lib/chat/chat-links";
import { MEMBERS_HIDDEN_COOKIE } from "@/lib/shell-cache/frame-copy";
import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { FIND_TIME_FORM_WORDS } from "@repo/chat-core/find-time-draft";
import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { CHANNEL_MEETING_WORDS } from "@repo/hooks/channel-meeting";
import { isCreateKind, type CreateKind } from "@repo/hooks/create-drafts";
import {
  CHAT_DETAILS_PANE,
  CONVERSATION_MENU_WORDS,
  CREATE_CARD_WORDS,
  LINKS_PANE_WORDS,
  MORE_CARD_WORDS,
  SIDE_PANE_WORDS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import type { SuggestedTaskForm } from "../ask/task-beside";
import { partsOf } from "../shell/opens-as";

/**
 * The one pane beside a conversation (R6Chat, R6Thread, R15Messages): who is
 * in it, a thread, a search inside it, its pinned messages, a channel's
 * details, or a form the composer's plus opened (`CreateKind`, #6450 step
 * 3c) or a card did. Only one shows at a time, over any it was opened from
 * (`panesOpen`), and all but Members left open is in the address, so Back, a
 * reload and its own arrow agree.
 */
export type SidePane = { kind: "thread"; rootId: string } | OpenedPane;

/** Any of them but a thread, which has an address of its own (`thread=`). */
export type OpenedPane =
  | CardPane
  /** A form to answer (#7590 part 3b), by the message it is in. */
  | { kind: "form"; messageId: string }
  | { kind: AskedPane };

/** A pane a card in the conversation fills in. */
type CardPane =
  /** New event, as a Find a time card fills it in (#7590). */
  | { kind: "schedule"; schedule: FindTimeSchedule }
  /** New task, as a suggested task's card under a message fills it in. */
  | { kind: "suggested-task"; form: SuggestedTaskForm };

/**
 * A pane the member opened: from the header, Search, Pinned (from a direct
 * conversation's menu), or the channel's details behind "...", or the
 * channel's next meeting from its card (#7689); from the composer's plus, one
 * of its forms, whose draft is kept while it is away
 * (`@repo/hooks/create-drafts`). Members here is the one opened from the
 * details, or asked for where it is never left open; where it is left open is
 * remembered (`useMembersShown`).
 */
export type AskedPane =
  | "members"
  | "search"
  | "pinned"
  | "details"
  | "meeting"
  /** A channel's Links, from its details (#7590). */
  | "links"
  | CreateKind;

const { pane: PANE_PARAM, item: ITEM_PARAM } = WEB_ADDRESS_PARAMS.chat;

/**
 * What a card filled its pane in with, by what its address calls it: no
 * address carries a form. Kept for the app's life, as a form's own row is
 * (`form-rows.ts`), so Back and Forward find it; after a reload there is none.
 */
const filled = new Map<string, CardPane>();

/** The card's own name for what it filled in. */
const itemOf = (pane: CardPane): string =>
  pane.kind === "schedule"
    ? pane.schedule.template.key
    : pane.form.suggestionId;

/** What opening `pane` puts in the address. */
export function paneParams(pane: OpenedPane): Record<string, string | null> {
  switch (pane.kind) {
    case "form":
      return { [PANE_PARAM]: pane.kind, [ITEM_PARAM]: pane.messageId };
    case "schedule":
    case "suggested-task":
      filled.set(itemOf(pane), pane);
      return { [PANE_PARAM]: pane.kind, [ITEM_PARAM]: itemOf(pane) };
    default:
      return { [PANE_PARAM]: pane.kind, [ITEM_PARAM]: null };
  }
}

/** Picks an address of that conversation's with `pane` open. */
export function namesPane(
  channelId: string,
  pane: SidePane,
): (address: string) => boolean {
  if (pane.kind === "thread") return () => false;
  const wants = { [CHAT_CHANNEL_PARAM]: channelId, ...paneParams(pane) };
  return (address) => {
    const { query } = partsOf(address);
    return Object.entries(wants).every(([name, is]) => query.get(name) === is);
  };
}

/** One of the details' own lists, in their place, with an arrow back to them. */
export const listInDetails = (list: "members" | "links") => ({
  [PANE_PARAM]: CHAT_DETAILS_PANE,
  [ITEM_PARAM]: list,
});

/**
 * The pane an address names, over the details where it is one of their lists.
 * Empty for none, for one this conversation hasn't got, and for a card's form
 * once what filled it in is gone.
 */
export function panesNamed(
  query: Pick<URLSearchParams, "get">,
  has: {
    /** It is a chapter's own channel, which has details and links. */
    channel: boolean;
    /** It lists its members: not a one-to-one conversation. */
    members: boolean;
    /** It is between chapters, with a search, a poll to make, and forms. */
    between: boolean;
  },
): OpenedPane[] {
  const kind = query.get(PANE_PARAM);
  const item = query.get(ITEM_PARAM);
  switch (kind) {
    case "details":
      if (!has.channel) return [];
      return item === "members" || item === "links"
        ? [{ kind }, { kind: item }]
        : [{ kind }];
    case "form":
      return item ? [{ kind, messageId: item }] : [];
    case "schedule":
    case "suggested-task": {
      const pane = item ? filled.get(item) : undefined;
      return pane?.kind === kind ? [pane] : [];
    }
    case "members":
      return has.members ? [{ kind }] : [];
    case "search":
    case "poll":
      return [{ kind }];
    default:
      return !has.between &&
        (kind === "pinned" || kind === "meeting" || isCreateKind(kind))
        ? [{ kind }]
        : [];
  }
}

/** What the arrow back to a pane says. */
export function paneName(
  pane: SidePane,
  { group }: { group: boolean },
): string {
  switch (pane.kind) {
    case "members":
      return group ? CONVERSATION_MENU_WORDS.people : SIDE_PANE_WORDS.members;
    case "thread":
    case "search":
    case "pinned":
    case "details":
      return SIDE_PANE_WORDS[pane.kind];
    case "links":
      return LINKS_PANE_WORDS.links;
    case "meeting":
      return CHANNEL_MEETING_WORDS.paneTitle;
    case "poll":
      return CREATE_CARD_WORDS.pollTitle;
    case "find_time":
      return FIND_TIME_FORM_WORDS.title;
    case "event":
    case "schedule":
      return EVENT_FORM_LABELS.newTitle;
    case "task":
    case "suggested-task":
      return TASK_FORM_LABELS.newTitle;
    case "form":
      return MORE_CARD_WORDS.form;
  }
}

/** What a card in a thread opens stands over the thread, and closes with it. */
const overThread = (pane: OpenedPane | undefined): boolean =>
  pane?.kind === "form" || pane?.kind === "schedule";

/**
 * Which panes are open, the one on top last: what closing it shows is the one
 * before it, or the conversation. The thread the address names, where the
 * conversation has threads (`allowsThreads`: not a one-to-one conversation or
 * the audit log), stands over any other pane it names, and only what a card in
 * the thread opened stands over the thread. With neither, Members, where it
 * has them and the member left them shown.
 */
export function panesOpen(input: {
  threadId: string | null;
  /** The conversation offers threads. */
  threads: boolean;
  /** The conversation lists its members: not a one-to-one one. */
  hasMembers: boolean;
  membersShown: boolean;
  /** What the address names besides (`panesNamed`). */
  asked?: readonly OpenedPane[];
}): SidePane[] {
  const { asked = [] } = input;
  if (input.threadId && input.threads) {
    const thread = { kind: "thread", rootId: input.threadId } as const;
    return overThread(asked.at(-1)) ? [thread, ...asked] : [...asked, thread];
  }
  if (asked.length > 0) return [...asked];
  return input.hasMembers && input.membersShown ? [{ kind: "members" }] : [];
}

/** An address with one of its parameters set, or taken off. */
function withParam(address: string, name: string, value: string | null) {
  const url = new URL(address, "https://frapp.invalid");
  if (value) url.searchParams.set(name, value);
  else url.searchParams.delete(name);
  return `${url.pathname}${url.search}`;
}

/**
 * An address with its thread set, or taken off: a conversation moved to
 * the page that shows its kind keeps the thread its link named.
 */
export function withThread(address: string, rootId: string | null): string {
  return withParam(address, CHAT_THREAD_PARAM, rootId);
}

/**
 * An address with the message a link named set, or taken off: a
 * conversation a page lands on or moves to still goes to that message.
 */
export function withMessage(address: string, messageId: string | null): string {
  return withParam(address, CHAT_MESSAGE_PARAM, messageId);
}

/**
 * Whether a channel opens with its members beside it. On by default, as
 * R6Chat draws it and today's chat does. Closing it is kept in today's own
 * cookie (`frapp_chat_members_hidden`, `lib/chat/members-panel.ts`, written
 * with `writePreferenceCookie`'s policy), so the choice is one setting while
 * a tester moves between the two apps.
 */
/** A year, as today's preference cookies last. */
const MEMBERS_HIDDEN_MAX_AGE = 60 * 60 * 24 * 365;

function readMembersHidden(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim() === `${MEMBERS_HIDDEN_COOKIE}=1`);
}

function writeMembersHidden(hidden: boolean): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie =
    `${MEMBERS_HIDDEN_COOKIE}=${hidden ? "1" : "0"}` +
    `; Path=/; Max-Age=${MEMBERS_HIDDEN_MAX_AGE}; SameSite=Lax${secure}`;
}

const never = () => () => {};

/**
 * Whether Members was left open, for the loading frame the server also
 * draws (`ConversationFrame`): shown until the browser can say, since the
 * server never sees the cookie. The page's own script hides it before that.
 */
export function useMembersLeftOpen(): boolean {
  return useSyncExternalStore(
    never,
    () => !readMembersHidden(),
    () => true,
  );
}

export function useMembersShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => !readMembersHidden());
  const set = useCallback((next: boolean) => {
    setShown(next);
    writeMembersHidden(!next);
  }, []);
  return [shown, set];
}
