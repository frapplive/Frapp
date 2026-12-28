import {
  type ComposerCard,
  composerCardEditLabel,
  composerCardThing,
} from "@repo/chat-core/composer-card";
import type { WaitingCardWarn } from "@repo/hooks/use-event-reach";
import { COMPOSER_CARD_WORDS, eventTypeColorKeyOrNull } from "@repo/validation";
import type { EventStripe } from "../chat-card/chat-card.model";
import type { Lands } from "../landing/landing.model";
import type { SymbolName } from "../symbol/symbol.model";

export type WaitingCardProps = Lands & {
  /** On its way with Send: dimmed in place, and nothing on it presses. */
  sending: boolean;
  /** Who here won't see it whole, under a rule at its foot. */
  warn?: WaitingCardWarn | null;
  /** Opens the form again, or the thing itself where it already exists. */
  onEdit: () => void;
  onRemove: () => void;
};

/** What the card shows and says, worked out once for both drawings. */
export function waitingCardDrawn(card: ComposerCard) {
  const { face } = card;
  const stripe: EventStripe | null =
    card.kind === "event"
      ? (eventTypeColorKeyOrNull(face.colour ?? null) ?? "plain")
      : null;
  return {
    stripe,
    holds: stripe ? ("striped" as const) : undefined,
    /** A document's or minutes' own mark, where a type has a color. */
    mark: (face.mark ?? null) as SymbolName | null,
    type: face.type || null,
    title: face.title,
    options: face.options ?? [],
    choice: face.multiple ? ("square" as const) : ("round" as const),
    meta: face.meta || null,
    editSymbol: card.made ? ("edit" as const) : ("opens" as const),
    editSays: composerCardEditLabel(card),
    removeSays: COMPOSER_CARD_WORDS.remove(composerCardThing(card)),
  };
}
