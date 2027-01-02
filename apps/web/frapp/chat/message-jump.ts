"use client";

import { useCallback } from "react";
import {
  useMessageJump as useSharedMessageJump,
  type JumpLanding,
} from "@repo/hooks/message-jump";
import { CHAT_MESSAGE_PARAM } from "@/lib/chat/chat-links";
import { useAddress } from "../shell/use-address";

export type { JumpLanding };

/**
 * A jump to one message in the open conversation (#6450): `@repo/hooks`'
 * `useMessageJump`, shared with the phone (#7585), with web's own way of
 * taking the one-shot `&message=` off the address once its jump is over.
 */
export function useMessageJump(
  input: Omit<Parameters<typeof useSharedMessageJump>[0], "consumeNamed">,
) {
  const address = useAddress();
  const consumeNamed = useCallback(
    (messageId: string) => address.consume(CHAT_MESSAGE_PARAM, messageId),
    [address],
  );
  return useSharedMessageJump({ ...input, consumeNamed });
}
