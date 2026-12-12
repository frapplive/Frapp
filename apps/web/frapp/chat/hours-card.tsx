"use client";

import type { HoursPayload } from "@repo/chat-core/integrations/payloads";
import { formatBareDateMedium, formatMinutesExact } from "@repo/formatting";
import { SERVICE_ENTRY_CARD_LABELS } from "@repo/hooks";
import { useCardServiceEntry } from "@repo/hooks/card-service-entry";
import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";
import { EmojiText } from "../ui/emoji";
import { CardLine, CardShell, CardType } from "../ui/message-card";
import type { RowKit } from "./row-kit";

/**
 * Service hours logged, posted in a conversation (#7590): "Sam logged 2
 * hours on Nov 14", then what for. Its review status is on the type line
 * ("Service hours · Approved"), as a task's is, from the entry as it is
 * now and never from the posted snapshot, whose status is Pending forever.
 * Only someone who may read the entry asks for it
 * (`canReadCardServiceEntry` in `@repo/hooks`, today's card's rule);
 * everyone else, and every card before its read is in, has no status.
 * Review happens on the service hours page, so the card offers nothing.
 */
export function HoursCard({
  payload,
  kit,
}: {
  payload: HoursPayload;
  kit: RowKit;
}) {
  const live = useCardServiceEntry(
    payload.entry_id,
    payload.user_id,
    kit.viewerId,
  );
  const description = payload.description.trim();

  return (
    <CardShell>
      <CardType>
        {live
          ? CHAT_CARD_WORDS.typed(
              MORE_CARD_WORDS.hours,
              SERVICE_ENTRY_CARD_LABELS[live.status],
            )
          : MORE_CARD_WORDS.hours}
      </CardType>
      <p className="fr:m-0 fr:text-body fr:break-words fr:text-text-muted">
        <span className="fr:font-semibold fr:text-text">
          <EmojiText text={payload.user_name} />
        </span>{" "}
        {MORE_CARD_WORDS.logged}{" "}
        <span className="fr:font-semibold fr:text-text">
          {formatMinutesExact(payload.duration_minutes)}
        </span>{" "}
        {MORE_CARD_WORDS.on}{" "}
        <span className="fr:font-semibold fr:text-text">
          {formatBareDateMedium(payload.date)}
        </span>
      </p>
      {description ? (
        <CardLine className="fr:mt-1 fr:whitespace-pre-wrap fr:break-words">
          &ldquo;
          <EmojiText text={payload.description} />
          &rdquo;
        </CardLine>
      ) : null}
    </CardShell>
  );
}
