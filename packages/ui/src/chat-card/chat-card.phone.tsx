import { Fragment, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { color } from "@repo/theme/phone";
import { emojiText } from "../emoji/emoji.phone";
import { phoneLook } from "../look/phone";
import { SkeletonWords } from "../skeleton/skeleton.phone";
import { Symbol } from "../symbol/symbol.phone";
import { chatCardLook } from "./chat-card.look";
import {
  CARD_LINES,
  type CardHeadProps,
  type CardFootProps,
  type CardLineProps,
  type CardPartProps,
  type CardSentenceProps,
  type CardState,
  type CardThingProps,
  chatCardPicks,
  type ChatCardProps,
  type EventStripe,
  THING_INK,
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

/** The type line a card leads with, and how it stands: "Hours · Approved". */
export function CardType({
  children,
  state,
}: {
  children: ReactNode;
  state?: CardState | null;
}) {
  return (
    <Text {...ui("type")}>
      {children}
      {state ? (
        <>
          {" · "}
          <Text {...ui("state", { ink: state.ink })}>{state.words}</Text>
        </>
      ) : null}
    </Text>
  );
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

/** What someone did, in one line. */
export function CardSentence({ says }: CardSentenceProps) {
  return (
    <Text {...ui("sentence")}>
      {says.map(({ words, ink }, at) => (
        <Fragment key={at}>
          {at ? " " : null}
          <Text {...ui("said", { ink })}>{emojiText(words, "body")}</Text>
        </Fragment>
      ))}
    </Text>
  );
}

/** A member's own words, as quoted. Nothing where they are blank. */
export function CardQuote({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <View {...ui("quote")}>
      <Text {...ui("quoted")}>{emojiText(text, "meta")}</Text>
    </View>
  );
}

/** Its last line, with what the card opens at the end of it. */
export function CardFoot({ children, end, over = "near" }: CardFootProps) {
  return (
    <View {...ui("beside", { over: over ?? undefined })}>
      <CardLine place="fills">{children}</CardLine>
      {end}
    </View>
  );
}

/** What the reader has already done here: "Answered". */
export function CardDone({ children }: { children: ReactNode }) {
  return (
    <View {...ui("beside", { over: "clear" })}>
      <Symbol name="check" size="small" />
      <CardLine ink="done">{children}</CardLine>
    </View>
  );
}

export function CardButtons({ children }: { children: ReactNode }) {
  return <View {...ui("buttons")}>{children}</View>;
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
      <View {...ui("thing")}>
        <View {...ui("mark")}>
          <Symbol name={symbol} tint={color.textMuted} />
        </View>
        <View {...ui("words")}>
          {type ? <CardType>{type}</CardType> : null}
          {coming ? (
            <>
              <SkeletonWords />
              <SkeletonWords size="meta" width="short" />
            </>
          ) : (
            <>
              <Text {...ui("title", { ink: THING_INK[read] })}>
                {emojiText(title, "body")}
              </Text>
              {line ? <CardLine>{line}</CardLine> : null}
            </>
          )}
        </View>
        {end ? <View style={styles.end}>{end}</View> : null}
      </View>
    </ChatCard>
  );
}

/** What a card of rows is, over them. */
export function CardHead({ symbol, title, count }: CardHeadProps) {
  return (
    <View {...ui("head")}>
      <Symbol name={symbol} tint={color.textMuted} />
      <CardTitle text={title} />
      {count == null ? null : <CardLine>{count}</CardLine>}
    </View>
  );
}

/** A part of a card of rows, under a hairline: rows, or words of its own. */
export function CardPart({ rows = false, children }: CardPartProps) {
  return (
    <View {...ui("part", { holds: rows ? undefined : "words" })}>
      {children}
    </View>
  );
}

/** Where a posted ticket or task stands, under its sender as a card does. */
export function CardStand({ children }: { children: ReactNode }) {
  return <View {...ui("stand")}>{children}</View>;
}

const styles = StyleSheet.create({ end: { alignSelf: "center" } });
