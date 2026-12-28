import { Fragment, type ReactNode, type Ref } from "react";
import { EmojiText } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import { SkeletonWords } from "../skeleton/skeleton.web";
import { Symbol } from "../symbol/symbol.web";
import type { ChatCardLook } from "./chat-card.look";
import {
  type CardFootProps,
  type CardLineProps,
  type CardHeadProps,
  type CardPartProps,
  type CardSentenceProps,
  type CardState,
  type CardThingProps,
  chatCardPicks,
  type ChatCardProps,
  type EventStripe,
  THING_INK,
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

/** The type line a card leads with, and how it stands: "Hours · Approved". */
export function CardType({
  children,
  state,
}: {
  children: ReactNode;
  state?: CardState | null;
}) {
  return (
    <p className={uiClass("type")}>
      {children}
      {state ? (
        <>
          {" · "}
          <span className={uiClass("state", { ink: state.ink })}>
            {state.words}
          </span>
        </>
      ) : null}
    </p>
  );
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

/** What someone did, in one line. */
export function CardSentence({ says }: CardSentenceProps) {
  return (
    <p className={uiClass("sentence", {}, "fr:break-words")}>
      {says.map(({ words, ink }, at) => (
        <Fragment key={at}>
          {at ? " " : null}
          <span className={uiClass("said", { ink })}>
            <EmojiText text={words} />
          </span>
        </Fragment>
      ))}
    </p>
  );
}

/** A member's own words, as quoted. Nothing where they are blank. */
export function CardQuote({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <div className={uiClass("quote")}>
      <p
        className={uiClass(
          "quoted",
          {},
          "fr:break-words fr:whitespace-pre-wrap",
        )}
      >
        <EmojiText text={text} />
      </p>
    </div>
  );
}

/** Its last line, with what the card opens at the end of it. */
export function CardFoot({ children, end, over = "near" }: CardFootProps) {
  const picks = { over: over ?? undefined };
  return (
    <div className={uiClass("beside", picks)}>
      <CardLine place="fills">{children}</CardLine>
      {end}
    </div>
  );
}

/** What the reader has already done here: "Answered". */
export function CardDone({ children }: { children: ReactNode }) {
  return (
    <div className={uiClass("beside", { over: "clear" })}>
      <Symbol name="check" size="small" />
      <CardLine ink="done">{children}</CardLine>
    </div>
  );
}

export function CardButtons({ children }: { children: ReactNode }) {
  return <div className={uiClass("buttons")}>{children}</div>;
}

/** Something shared: a document, or an event this reader can't open. */
export function CardThing({
  symbol,
  read,
  coming,
  type,
  title,
  line,
  end,
}: CardThingProps) {
  return (
    <ChatCard>
      <div className={uiClass("thing")}>
        <span className={uiClass("mark")}>
          <Symbol name={symbol} size="regular" className="fr:text-text-muted" />
        </span>
        <div className={uiClass("words")}>
          {type ? <CardType>{type}</CardType> : null}
          {coming ? (
            <>
              <SkeletonWords />
              <SkeletonWords size="meta" width="short" />
            </>
          ) : (
            <>
              <p
                className={uiClass(
                  "title",
                  { ink: THING_INK[read] },
                  "fr:break-words",
                )}
              >
                <EmojiText text={title} />
              </p>
              {line ? <CardLine>{line}</CardLine> : null}
            </>
          )}
        </div>
        {end ? <div className="fr:self-center">{end}</div> : null}
      </div>
    </ChatCard>
  );
}

/** What a card of rows is, over them. */
export function CardHead({
  symbol,
  title,
  count,
  atRef,
}: CardHeadProps & { atRef?: Ref<HTMLDivElement> }) {
  return (
    <div ref={atRef} className={uiClass("head")}>
      <Symbol name={symbol} size="regular" className="fr:text-text-muted" />
      <CardTitle text={title} />
      {count == null ? null : <CardLine>{count}</CardLine>}
    </div>
  );
}

/** A part of a card of rows, under a hairline: rows, or words of its own. */
export function CardPart({ rows = false, children }: CardPartProps) {
  return (
    <div className={uiClass("part", { holds: rows ? undefined : "words" })}>
      {children}
    </div>
  );
}

/** Where a posted ticket or task stands, under its sender as a card does. */
export function CardStand({ children }: { children: ReactNode }) {
  return <div className={uiClass("stand")}>{children}</div>;
}
