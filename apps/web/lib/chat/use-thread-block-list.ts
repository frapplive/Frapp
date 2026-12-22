"use client";

import { createContext, useContext } from "react";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  useThreadBlockList as useSharedThreadBlockList,
  type ThreadBlockList,
} from "@repo/hooks/use-thread-block-list";

/**
 * The block list's floor as persisted beside the first-chunk tails
 * (`CachedBlockFloor` in `first-chunk-cache.ts`, #2688), published by
 * `ChatProvider` for the scope in effect. `null` outside the provider or when
 * nothing is cached, which is the behavior without a floor.
 */
export const CachedBlockFloorContext =
  createContext<ReadonlySet<string> | null>(null);

/** The shared block-list plumbing, over the floor this browser kept. */
export function useThreadBlockList(
  messages: readonly ChatMessage[],
  viewerId: string | null,
): ThreadBlockList {
  return useSharedThreadBlockList(
    messages,
    viewerId,
    useContext(CachedBlockFloorContext),
  );
}
