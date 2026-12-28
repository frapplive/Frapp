import { cardFacts } from "@repo/chat-core/card-lines";
import type { ReactNode } from "react";

export type ForwardedCardProps = {
  /** What it is: "Forwarded". */
  type: string;
  author: string;
  /** When it was first sent, and the channel, as far as they are known. */
  when?: string | null;
  channel?: string | null;
  /** What stands in place of it all, where this reader can't see it. */
  instead?: string | null;
  /** How many files came with it. */
  files?: string | null;
  /** Its words and its GIF. */
  children?: ReactNode;
};

/** What follows the author, on the same line. */
export const bylineOf = ({
  when,
  channel,
}: Pick<ForwardedCardProps, "when" | "channel">) =>
  cardFacts(when, channel && `in #${channel}`);
