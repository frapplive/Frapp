import { ASK_COPY } from "@repo/validation";
import type { ReactNode } from "react";

export type ChannelTurnProps = {
  /** The turn, as the Ask page draws it. */
  children: ReactNode;
  /** Takes it out of the channel. Left out while it is being answered. */
  onDismiss?: () => void;
};

/** Whose it is, and that no one else sees it. */
export const CHANNEL_TURN_LABEL = `${ASK_COPY.name}. ${ASK_COPY.only_you}.`;
