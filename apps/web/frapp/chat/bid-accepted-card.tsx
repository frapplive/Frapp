"use client";

import Link from "next/link";
import type { ChatMessage } from "@repo/chat-core/types";
import { HOUSE_FLOOR_ROOMS_MAX } from "@repo/hooks/house-layout";
import { BID_WORDS } from "@repo/validation";
import { CHAT_PATH } from "../shell/pages";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { CardLine, CardShell, CardTitle } from "../ui/message-card";

/**
 * A `bid_accepted` message's payload (#6561), as the API posts it to the
 * chapter's # Rush card channel. Written only by the server.
 */
export type BidAcceptedPayload = {
  candidate_id: string;
  display_name: string;
  class_id: string | null;
  class_name: string | null;
  class_yes: number;
  class_size: number;
  class_channel_id: string | null;
};

/**
 * Reads the payload, or null when it doesn't read (a build that doesn't
 * know the kind shows its `content` line instead).
 *
 * TODO(#6561): move to `@repo/chat-core`'s `readDrawnCard`, so the phone's
 * timeline reads the same card.
 */
export function readBidAcceptedPayload(
  message: Pick<ChatMessage, "kind" | "payload" | "is_deleted">,
): BidAcceptedPayload | null {
  if (message.kind !== "bid_accepted" || message.is_deleted) return null;
  const raw = message.payload as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== "object") return null;
  const name = raw.display_name;
  const yes = Number(raw.class_yes);
  const size = Number(raw.class_size);
  if (typeof name !== "string" || !name.trim()) return null;
  if (!Number.isFinite(yes) || !Number.isFinite(size)) return null;
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() ? value : null;
  return {
    candidate_id: typeof raw.candidate_id === "string" ? raw.candidate_id : "",
    display_name: name.trim(),
    class_id: text(raw.class_id),
    class_name: text(raw.class_name),
    class_yes: Math.max(0, Math.floor(yes)),
    class_size: Math.max(0, Math.floor(size)),
    class_channel_id: text(raw.class_channel_id),
  };
}

/**
 * "Leo Park said yes": the card's title, `BID_WORDS.rushCard`'s first part.
 *
 * TODO(#6561): move to BID_WORDS as its own word.
 */
export const saidYes = (name: string) => `${name} said yes`;

/** "Spring 2027 · 3 of 5", or "3 of 5" with no class. */
export function bidAcceptedLine(payload: BidAcceptedPayload): string {
  return [
    payload.class_name ?? "",
    `${payload.class_yes} of ${payload.class_size}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Where Say welcome goes: the class's own channel, else Chat. */
export function sayWelcomeHref(payload: BidAcceptedPayload): string {
  return payload.class_channel_id
    ? `${CHAT_PATH}?channel=${encodeURIComponent(payload.class_channel_id)}`
    : CHAT_PATH;
}

/**
 * The # Rush card for a yes to a bid (`N-BidStates`, "The # Rush card";
 * #6561): the class's floor of the house with the new room lit (a row of
 * rooms, since the card carries counts, not the class's members), "Leo Park
 * said yes", "Spring 2027 · 3 of 5", and Say welcome, which opens the
 * class's own channel at its composer.
 *
 * The floor: one lit room per yes, the newest (the last) ringed in the
 * chapter's colour, then one dashed room per bid still out, at most one
 * floor's width (`HOUSE_FLOOR_ROOMS_MAX`).
 */
export function BidAcceptedCard({ payload }: { payload: BidAcceptedPayload }) {
  const size = Math.min(
    HOUSE_FLOOR_ROOMS_MAX,
    Math.max(payload.class_size, payload.class_yes),
  );
  const lit = Math.min(size, payload.class_yes);
  return (
    <CardShell>
      <div className="fr:flex fr:items-center fr:gap-4">
        <div
          aria-hidden="true"
          data-bid-floor=""
          className="fr:flex fr:shrink-0 fr:flex-wrap fr:gap-1 fr:rounded-tile fr:border fr:border-house-edge fr:bg-pane fr:p-1.5"
        >
          {Array.from({ length: size }, (_, index) => (
            <span
              key={index}
              data-bid-room={
                index === lit - 1 ? "newest" : index < lit ? "lit" : "out"
              }
              className={cn(
                "fr:block fr:size-face-small fr:rounded-tile fr:border",
                index < lit
                  ? "fr:border-house-lit-edge fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:shadow-room-glow"
                  : "fr:border-dashed fr:border-house-blueprint fr:bg-house-dark",
                index === lit - 1 &&
                  "fr:border-accent-primary fr:ring-2 fr:ring-accent-primary",
              )}
            />
          ))}
        </div>
        <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
          <CardTitle text={saidYes(payload.display_name)} />
          <CardLine>{bidAcceptedLine(payload)}</CardLine>
          <div className="fr:mt-1">
            <Button asChild size="small">
              <Link href={sayWelcomeHref(payload)}>{BID_WORDS.sayWelcome}</Link>
            </Button>
          </div>
        </div>
      </div>
    </CardShell>
  );
}
