import { webLook } from "../look/web";
import type { ChatCardLook } from "./chat-card.look";
import { chatCardPicks, type ChatCardProps } from "./chat-card.model";

const ui = webLook<ChatCardLook>("chat-card");

export function ChatCard({ children, ...rest }: ChatCardProps) {
  const picks = chatCardPicks(rest);
  return (
    <div className={ui("frame", { holds: picks.holds })}>
      {picks.stripe ? (
        <span
          aria-hidden="true"
          className={ui("stripe", { stripe: picks.stripe })}
        />
      ) : null}
      {children}
    </div>
  );
}
