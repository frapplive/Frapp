import { useCallback } from "react";
import { useRouter } from "expo-router";
import { asRoute } from "@/lib/href";
import {
  SHELL_PATHS,
  askAboutPath,
  type AskFromKind,
} from "../shell/places";
import {
  useKeepAskDraftFromBridge,
  useStartNewAskThread,
} from "./ask-open-context";

export interface OpenAskOptions {
  /** Words to place in the field (Search's "about …"). Keeps existing draft when omitted. */
  words?: string;
  /** Record to attach as the field's chip (⋯ on an event, task, or channel). */
  opened?: { kind: AskFromKind; id: string };
  /** Whether to push (default) or replace (Search) the `/ask` screen. */
  mode?: "push" | "replace";
  /** Optional navigator override (e.g. PlusSheet's `onOpen`). */
  onNavigate?: (path: string) => void;
}

/**
 * Shared way-in helper for Frapp Intelligence on the phone (#8548): every
 * way in (chat list row, Search, the plus, ⋯ on an event/task/channel)
 * starts a new thread, except when a question is still being answered — in
 * which case it opens the waiting thread without dropping it. Any draft
 * already in the field is kept unless `words` are passed.
 */
export function useOpenAsk() {
  const router = useRouter();
  const startNewThread = useStartNewAskThread();
  const keepDraft = useKeepAskDraftFromBridge();
  return useCallback(
    ({ words, opened, mode = "push", onNavigate }: OpenAskOptions = {}) => {
      startNewThread();
      if (words?.trim()) keepDraft(words.trim());
      const path = opened
        ? askAboutPath(opened.kind, opened.id)
        : SHELL_PATHS.ask;
      if (onNavigate) {
        onNavigate(path);
      } else if (mode === "replace") {
        router.replace(asRoute(path));
      } else {
        router.push(asRoute(path));
      }
    },
    [keepDraft, router, startNewThread],
  );
}
