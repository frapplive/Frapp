"use client";

import { usePathname } from "next/navigation";
import { useCallback } from "react";
import { PAGE_PATHS } from "../shell/pages";
import { useAskHost } from "./ask-host";

export interface OpenAskOptions {
  /** Words to place in the field (Find's "about …"). Keeps existing draft when omitted. */
  words?: string;
  /** Open as the docked panel (default, unless already on `/ask`) or navigate to `/ask`. */
  where?: "panel" | "page";
  /** Navigator callback when `where === "page"` (e.g. FindDialog's `onNavigate`). */
  onNavigate?: (path: string) => void;
}

/**
 * Shared way-in helper for Frapp Intelligence on web (#8548): every way in
 * (chat list row, Find, ⋯ on an event/task/channel) starts a new thread,
 * except when a question is still being answered — in which case it opens the
 * waiting thread without dropping it. Any draft already in the field is kept
 * unless `words` are handed in.
 */
export function useOpenAsk() {
  const host = useAskHost();
  const pathname = usePathname();
  return useCallback(
    ({ words, where = "panel", onNavigate }: OpenAskOptions = {}) => {
      host?.startNewThread?.();
      if (words?.trim()) host?.handDraft?.(words.trim());
      host?.showChat?.();
      if (where === "page" && onNavigate) {
        host?.setPanel?.(false);
        onNavigate(PAGE_PATHS.ask);
      } else if (pathname !== PAGE_PATHS.ask) {
        host?.setPanel?.(true);
      }
    },
    [host, pathname],
  );
}
