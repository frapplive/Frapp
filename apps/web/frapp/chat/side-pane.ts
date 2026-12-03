"use client";

import { useCallback, useState } from "react";
import { CHAT_THREAD_PARAM } from "@/lib/chat/chat-links";

/**
 * The one pane beside a conversation (R6Chat, R6Thread): who is in it, or a
 * thread. Only one is open at a time; a thread takes the pane from Members,
 * and closing the thread gives it back.
 */
export type SidePane = { kind: "members" } | { kind: "thread"; rootId: string };

/**
 * Which pane is open: the thread the address names, where the conversation
 * has threads (`channelAllowsThreads`: not a one-to-one conversation or the
 * audit log), else Members, where it has them and the member left them
 * shown. The thread lives in the address (`?thread=`), as today's chat keeps
 * it, so a reload and Back reopen it.
 */
export function sidePaneFor(input: {
  threadId: string | null;
  /** The conversation offers threads. */
  threads: boolean;
  /** The conversation lists its members: not a one-to-one one. */
  hasMembers: boolean;
  membersShown: boolean;
}): SidePane | null {
  if (input.threadId && input.threads) {
    return { kind: "thread", rootId: input.threadId };
  }
  return input.hasMembers && input.membersShown ? { kind: "members" } : null;
}

/**
 * An address with its thread set, or taken off: a conversation moved to
 * the page that shows its kind keeps the thread its link named.
 */
export function withThread(address: string, rootId: string | null): string {
  const url = new URL(address, "https://frapp.invalid");
  if (rootId) url.searchParams.set(CHAT_THREAD_PARAM, rootId);
  else url.searchParams.delete(CHAT_THREAD_PARAM);
  return `${url.pathname}${url.search}`;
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
