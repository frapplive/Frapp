import { View } from "react-native";
import { phoneLook } from "../look/phone";
import { chatCardLook } from "./chat-card.look";
import { chatCardPicks, type ChatCardProps } from "./chat-card.model";

const ui = phoneLook(chatCardLook);

export function ChatCard({ children, ...rest }: ChatCardProps) {
  const picks = chatCardPicks(rest);
  return (
    <View {...ui("frame", { holds: picks.holds })}>
      {picks.stripe ? (
        <View {...ui("stripe", { stripe: picks.stripe })} />
      ) : null}
      {children}
    </View>
  );
}
