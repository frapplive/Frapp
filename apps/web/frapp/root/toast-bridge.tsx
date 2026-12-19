"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/lib/hooks/use-toast";
import { toast } from "../ui/toast";

/**
 * Draws the plumbing's toasts in the new look (#6450).
 *
 * The chat hot path the new tree opens by name (`useChatChannel`, the
 * outbox's `ChatProvider`, your own status) reports a refusal through
 * today's toast store, `lib/hooks/use-toast`, which today's `Toaster`
 * draws. The new tree has its own root and never mounts that `Toaster`, so
 * without this a failed edit or a status that didn't save would say
 * nothing. This reads the same store and shows each new toast through the
 * new tree's own `toast`: one line, a title and its description joined.
 *
 * A toast's action (an Undo element built for today's look) is not carried
 * over; none of the plumbing the new tree opens sends one.
 */
export function ToastBridge() {
  const { toasts } = useToast();
  const shown = useRef<string | null>(null);
  useEffect(() => {
    // The store keeps one toast at a time, newest first.
    const newest = toasts[0];
    if (!newest || newest.open === false || shown.current === newest.id) {
      return;
    }
    shown.current = newest.id;
    const line = toastLine(newest.title, newest.description);
    if (line) toast({ line, track: "toast-bridge: line" });
  }, [toasts]);
  return null;
}

/** "Copy failed. Open the channel and copy the address bar." */
export function toastLine(title: unknown, description: unknown): string {
  const parts = [title, description]
    .filter((part): part is string => typeof part === "string")
    .map((part) => part.trim())
    .filter(Boolean);
  const [first = "", second] = parts;
  if (second === undefined) return first;
  return /[.!?]$/.test(first) ? `${first} ${second}` : `${first}. ${second}`;
}
