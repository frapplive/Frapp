import { View } from "react-native";
import { phoneLook } from "../look/phone";
import { chatCardLook } from "./chat-card.look";
import {
  chatCardPicks,
  type ChatCardProps,
  type EventStripe,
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
