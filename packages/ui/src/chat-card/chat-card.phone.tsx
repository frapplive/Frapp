import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { chatCardLook } from "./chat-card.look";
import {
  type CardLineProps,
  chatCardPicks,
  type ChatCardProps,
  type EventStripe,
  CARD_LINES,
} from "./chat-card.model";

const ui = phoneLook(chatCardLook);

export function ChatCard({ children, ...rest }: ChatCardProps) {
  const picks = chatCardPicks(rest);
  return (
    <View {...ui("frame", { holds: picks.holds })}>
      {picks.stripe ? <ChatCardStripe stripe={picks.stripe} /> : null}
      {children}
    </View>
  );
}

/** The stripe alone, for the event card waiting in the composer's box. */
export function ChatCardStripe({ stripe }: { stripe: EventStripe }) {
  return <View {...ui("stripe", { stripe })} />;
}

/** The type line a card leads with: "Event · Brotherhood", "Poll", "Task". */
export function CardType({ children }: { children: ReactNode }) {
  return <Text {...ui("type")}>{children}</Text>;
}

/** The card's title, in the member's own words. */
export function CardTitle({ text }: { text: string }) {
  return <Text {...ui("title")}>{emojiText(text, "body")}</Text>;
}

/** A line of facts or a state, quiet. */
export function CardLine({ children, lines, ...picks }: CardLineProps) {
  return (
    <Text {...ui("line", picks)} numberOfLines={lines && CARD_LINES[lines]}>
      {children}
    </Text>
  );
}
