import type { ChatMessage } from "@repo/chat-core/types";
import {
  useThreadBlockList as useSharedThreadBlockList,
  type ThreadBlockList,
} from "@repo/hooks/use-thread-block-list";
import { useKeptBlockFloor } from "@/lib/launch/kept-block-floor";

/** The shared block-list plumbing, over the floor kept from the last launch. */
export function useThreadBlockList(
  messages: readonly ChatMessage[],
  viewerId: string | null,
): ThreadBlockList {
  return useSharedThreadBlockList(messages, viewerId, useKeptBlockFloor());
}
