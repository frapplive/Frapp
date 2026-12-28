import type { ReactNode } from "react";
import { EmojiText } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import type { ChatCardLook } from "./chat-card.look";
import {
  type CardLineProps,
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

/** The type line a card leads with: "Event · Brotherhood", "Poll", "Task". */
export function CardType({ children }: { children: ReactNode }) {
  return <p className={uiClass("type")}>{children}</p>;
}

/**
 * The card's title, in the member's own words. `id` lets what the card holds
 * be named by it (a poll's options are a group named by its question).
 */
export function CardTitle({ text, id }: { text: string; id?: string }) {
  return (
    <p id={id} className={uiClass("title", {}, "fr:break-words")}>
      <EmojiText text={text} />
    </p>
  );
}

/** Words cut short after so many lines. */
const LINES_CLASSES = {
  one: "fr:truncate",
  two: "fr:line-clamp-2",
  three: "fr:line-clamp-3 fr:whitespace-pre-wrap",
} as const;
/** A member's own line breaks are kept. */
const WHOLE_CLASS = "fr:whitespace-pre-wrap";

/** A line of facts or a state, quiet. */
export function CardLine({ children, lines, ...picks }: CardLineProps) {
  const cutClass = lines ? LINES_CLASSES[lines] : WHOLE_CLASS;
  return (
    <p
      className={uiClass(
        "line",
        picks,
        `fr:break-words fr:tabular-nums ${cutClass}`,
      )}
    >
      {children}
    </p>
  );
}
