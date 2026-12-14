"use client";

import { useCallback, useState } from "react";
import { CHAT_MESSAGE_PARAM, CHAT_THREAD_PARAM } from "@/lib/chat/chat-links";
import type { FindTimeSchedule } from "@repo/chat-core/find-time-schedule";
import type { FormPageView } from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import type { CreateKind } from "@repo/hooks/create-drafts";

/**
 * The one pane beside a conversation (R6Chat, R6Thread, R15Messages): who is
 * in it, a thread, a search inside it, its pinned messages, a channel's
 * details, or a form the composer's plus opened (a poll, an event or a task,
 * #6450 step 3c). Only one is open at a time.
 */
export type SidePane =
  | { kind: "members" }
  | { kind: "thread"; rootId: string }
  | { kind: "person"; userId: string }
  | { kind: "form"; message: ChatMessage; view: FormPageView }
  | { kind: "schedule"; schedule: FindTimeSchedule }
  | { kind: AskedPane };

/**
 * A form a card opened (#7590 part 3b): the form to answer, or its
 * creator's Responses. The row as the card had it when pressed, which the
 * pane keeps for a form the conversation doesn't hold live (a thread's).
 */
export type OpenForm = { message: ChatMessage; view: FormPageView };

/**
 * A pane the member opened, for this visit only: from the header, Search,
 * Pinned (from a direct conversation's menu), or the channel's details
 * behind "...", or the channel's next meeting from its card (#7689); from
 * the composer's plus, a poll's, an event's or a task's form, whose draft is kept while it is away (`@repo/hooks/create-drafts`).
 * Not remembered as Members is; a conversation never opens on one.
 */
export type AskedPane =
  | "search"
  | "pinned"
  | "details"
  | "meeting"
  /** The member's own lists from More (#7590): Saved, Threads, a channel's Links. */
  | "saved"
  | "threads"
  | "links"
  | CreateKind;

/**
 * Which pane is open. In order: the thread the address names, where the
 * conversation has threads (`channelAllowsThreads`: not a one-to-one
 * conversation or the audit log); the pane the member asked for from the
 * header, where the conversation offers it; else Members, where it has them
 * and the member left them shown.
 *
 * A thread takes the pane from whatever held it, and closing the thread
 * gives it back: a search stays where it was under a thread opened from one
 * of its results. The thread lives in the address (`?thread=`), as today's
 * chat keeps it, so a reload and Back reopen it.
 */
export function sidePaneFor(input: {
  threadId: string | null;
  /** The conversation offers threads. */
  threads: boolean;
  /** The conversation lists its members: not a one-to-one one. */
  hasMembers: boolean;
  membersShown: boolean;
  /** The pane the member opened from the header, if any. */
  asked?: AskedPane | null;
  /**
   * A member whose profile a press on a name, face or chip opened (#3726):
   * it takes the pane as a header pane does, and a thread opened after it
   * takes it back.
   */
  person?: string | null;
  /** A form a card opened, which takes the pane as a profile does. */
  form?: OpenForm | null;
  /**
   * New event a Find a time's Schedule opened (#7590), which takes the pane
   * as a profile does.
   */
  schedule?: FindTimeSchedule | null;
  /**
   * The details are a channel's. A direct conversation has none: its three
   * dots are a menu, which is also where its pinned list opens from.
   */
  channel?: boolean;
}): SidePane | null {
  if (input.threadId && input.threads) {
    return { kind: "thread", rootId: input.threadId };
  }
  if (input.person) return { kind: "person", userId: input.person };
  if (input.form) return { kind: "form", ...input.form };
  if (input.schedule) return { kind: "schedule", schedule: input.schedule };
  // The details and the Links are a channel's own.
  const channelOnly = input.asked === "details" || input.asked === "links";
  if (input.asked && (!channelOnly || input.channel)) {
    return { kind: input.asked };
  }
  return input.hasMembers && input.membersShown ? { kind: "members" } : null;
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
 * a tester moves between the two apps. The new tree draws only in the
 * browser, so there is no server render to agree with.
 */
const MEMBERS_HIDDEN_COOKIE = "frapp_chat_members_hidden";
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

export function useMembersShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => !readMembersHidden());
  const set = useCallback((next: boolean) => {
    setShown(next);
    writeMembersHidden(!next);
  }, []);
  return [shown, set];
}
