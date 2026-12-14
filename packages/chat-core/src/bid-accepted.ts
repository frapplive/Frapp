import type { ChatMessage } from "./types";

/**
 * A yes to a bid in the # Rush card channel (Cutover 4.3, #6561): the
 * `bid_accepted` message's payload, as the API's `BidWelcomeService` posts
 * it. Written only by the server; read here once for web and the phone,
 * beside `readDrawnCard` (`card-lines.ts`), whose union it isn't part of
 * because each app draws it as its own card ahead of the others.
 */
export type BidAcceptedPayload = {
  candidate_id: string | null;
  display_name: string;
  class_id: string | null;
  class_name: string | null;
  class_yes: number;
  class_size: number;
  class_channel_id: string | null;
};

const count = (value: unknown): number => {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) && number >= 0
    ? Math.floor(number)
    : 0;
};

const words = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

/**
 * The card's payload, or null when it isn't one this build can draw (another
 * kind, a deleted message, or no name to say), which then shows its
 * `content` line instead.
 */
export function readBidAcceptedPayload(
  message: Pick<ChatMessage, "kind" | "payload" | "is_deleted">,
): BidAcceptedPayload | null {
  if (message.kind !== "bid_accepted" || message.is_deleted) return null;
  const payload = message.payload as Record<string, unknown> | null | undefined;
  if (!payload || typeof payload !== "object") return null;
  const name = words(payload.display_name);
  if (!name) return null;
  return {
    candidate_id: words(payload.candidate_id),
    display_name: name,
    class_id: words(payload.class_id),
    class_name: words(payload.class_name),
    class_yes: count(payload.class_yes),
    class_size: count(payload.class_size),
    class_channel_id: words(payload.class_channel_id),
  };
}
