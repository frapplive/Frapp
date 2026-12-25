import { webLook } from "../look/web";
import type { ChatCardLook } from "./chat-card.look";
import {
  chatCardPicks,
  type ChatCardProps,
  type EventStripe,
} from "./chat-card.model";

const uiClass = webLook<ChatCardLook>("chat-card");

export function ChatCard({ children, ...rest }: ChatCardProps) {
  const picks = chatCardPicks(rest);
  return (
    <div className={uiClass("frame", { holds: picks.holds })}>
      {picks.stripe ? <ChatCardStripe stripe={picks.stripe} /> : null}
      {children}
    </div>
  );
}

/** The stripe alone, for the event card waiting in the composer's box. */
export function ChatCardStripe({ stripe }: { stripe: EventStripe }) {
  return <span aria-hidden="true" className={uiClass("stripe", { stripe })} />;
}
