"use client";

import {
  useMessageJump as useSharedMessageJump,
  type JumpLanding,
  type JumpNotice,
} from "@repo/hooks/message-jump";
import { consumeAddressParam } from "@/lib/address/address";
import { CHAT_MESSAGE_PARAM } from "@/lib/chat/chat-links";

export type { JumpLanding, JumpNotice };

/** Takes `&message=` off the address once its jump is over. */
function consumeNamed(messageId: string) {
  consumeAddressParam(CHAT_MESSAGE_PARAM, messageId);
}

/**
 * A jump to one message in the open conversation (#6450): `@repo/hooks`'
 * `useMessageJump`, shared with the phone (#7585), with web's own way of
 * taking the one-shot `&message=` off the address.
 */
export function useMessageJump(
  input: Omit<Parameters<typeof useSharedMessageJump>[0], "consumeNamed">,
) {
  return useSharedMessageJump({ ...input, consumeNamed });
}
