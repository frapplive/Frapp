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
 * Which pane is open: the thread the address names, else Members where the
 * member left it shown. The thread lives in the address (`?thread=`), as
 * today's chat keeps it, so a reload, Back and a copied link all reopen it.
 */
export function sidePaneFor(input: {
  threadId: string | null;
  membersShown: boolean;
}): SidePane | null {
  if (input.threadId) return { kind: "thread", rootId: input.threadId };
  return input.membersShown ? { kind: "members" } : null;
}

/**
 * The address with its thread set or taken off, kept on the page the
 * window shows (`/chat` or `/messages`), with everything else it names.
 */
export function threadAddress(href: string, rootId: string | null): string {
  const url = new URL(href);
  if (rootId) url.searchParams.set(CHAT_THREAD_PARAM, rootId);
  else url.searchParams.delete(CHAT_THREAD_PARAM);
  return `${url.pathname}${url.search}`;
}

/**
 * Whether a channel opens with its members beside it. On by default, as
 * R6Chat draws it and today's chat does, and remembered in this browser once
 * the member closes it. A convenience, so storage that can't be read or
 * written leaves it on.
 */
const MEMBERS_HIDDEN_KEY = "frapp:chat-members-hidden";

function readMembersHidden(): boolean {
  try {
    return window.localStorage.getItem(MEMBERS_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMembersHidden(hidden: boolean): void {
  try {
    if (hidden) window.localStorage.setItem(MEMBERS_HIDDEN_KEY, "1");
    else window.localStorage.removeItem(MEMBERS_HIDDEN_KEY);
  } catch {
    // Kept for this visit only.
  }
}

export function useMembersShown(): [boolean, (shown: boolean) => void] {
  const [shown, setShown] = useState(() => !readMembersHidden());
  const set = useCallback((next: boolean) => {
    setShown(next);
    writeMembersHidden(!next);
  }, []);
  return [shown, set];
}
