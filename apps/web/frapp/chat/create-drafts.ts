"use client";

import { useSyncExternalStore } from "react";
import type { PlusMenuRowCommand } from "@repo/chat-core/plus-menu";

/** A form the plus opens beside the conversation (R6Composer, #6450 step 3c). */
export type CreateKind = Extract<PlusMenuRowCommand, "poll" | "event" | "task">;

/**
 * The plus's forms keep their drafts (principle 21): one per form per
 * conversation, for this tab, kept when the form leaves the pane (a thread
 * takes it, another conversation opens, the narrow back arrow) and dropped
 * only when the form posts or the member discards it. Keyed by the member
 * too, so another account signed in on this tab never opens on one.
 *
 * A form owns its fields while it is open and reports each edit here; only
 * which forms hold a draft is read back as state, for the plus's Draft mark.
 */
const drafts = new Map<string, unknown>();
const listeners = new Set<() => void>();
let version = 0;

const keyOf = (viewerId: string | null, channelId: string, kind: CreateKind) =>
  `${viewerId ?? ""}\u0000${channelId}\u0000${kind}`;

function changed() {
  version += 1;
  for (const listener of listeners) listener();
}

export function keptCreateDraft<T>(
  viewerId: string | null,
  channelId: string,
  kind: CreateKind,
): T | undefined {
  return drafts.get(keyOf(viewerId, channelId, kind)) as T | undefined;
}

/** Keeps `draft`, or drops the kept one when `draft` is `undefined`. */
export function keepCreateDraft(
  viewerId: string | null,
  channelId: string,
  kind: CreateKind,
  draft: unknown,
): void {
  const key = keyOf(viewerId, channelId, kind);
  const had = drafts.has(key);
  if (draft === undefined) drafts.delete(key);
  else drafts.set(key, draft);
  // Only whether one is kept is state: typing doesn't re-render the chat.
  if (had !== drafts.has(key)) changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Which of the conversation's forms hold a draft, for the plus's marks. */
export function useKeptCreateKinds(
  viewerId: string | null,
  channelId: string,
): ReadonlySet<CreateKind> {
  // Re-read whenever a draft is kept or dropped anywhere.
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  const kinds = new Set<CreateKind>();
  for (const kind of ["poll", "event", "task"] as const) {
    if (drafts.has(keyOf(viewerId, channelId, kind))) kinds.add(kind);
  }
  return kinds;
}

/** Forgets every kept draft: for tests. */
export function forgetCreateDrafts(): void {
  drafts.clear();
  changed();
}
