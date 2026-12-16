"use client";

import Link from "next/link";
import type { BidAcceptedPayload } from "@repo/chat-core/bid-accepted";
import { HOUSE_FLOOR_ROOMS_MAX } from "@repo/validation/house-layout";
import { BID_WORDS } from "@repo/validation";
import { CHAT_PATH } from "../shell/pages";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { CardLine, CardShell, CardTitle } from "../ui/message-card";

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
          <CardTitle text={BID_WORDS.saidYes(payload.display_name)} />
          <CardLine>
            {BID_WORDS.classCount(
              payload.class_name,
              payload.class_yes,
              payload.class_size,
            )}
          </CardLine>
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
