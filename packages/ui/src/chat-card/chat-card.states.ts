import type {
  CardLineProps,
  CardSentenceProps,
  CardState,
  CardThingProps,
  ChatCardProps,
} from "./chat-card.model";

/**
 * Every state the card can be in: the parts either drawing must show in it,
 * and what each part is picked to be. Written out, not worked out from the
 * model.
 */
export const chatCardStates: Record<
  string,
  {
    props: Omit<ChatCardProps, "children">;
    draws: {
      frame: { holds: "words" | "striped" | "rows" };
      stripe?: { stripe: NonNullable<ChatCardProps["stripe"]> };
    };
  }
> = {
  "a poll or a task": { props: {}, draws: { frame: { holds: "words" } } },
  "an event in its type's colour": {
    props: { stripe: "coral" },
    draws: { frame: { holds: "striped" }, stripe: { stripe: "coral" } },
  },
  "an event whose type has no colour": {
    props: { stripe: "plain" },
    draws: { frame: { holds: "striped" }, stripe: { stripe: "plain" } },
  },
  "a list of rows": {
    props: { flush: true },
    draws: { frame: { holds: "rows" } },
  },
};

/** Every way a line stands on it. */
export const cardLineStates: Record<string, Omit<CardLineProps, "children">> = {
  "a fact under the title": {},
  "one a little under it": { over: "near" },
  "one clear of it": { over: "clear" },
  "a state, on its own": { over: "far" },
  "one beside a button": { place: "fills" },
  "one that gives way to a link": { place: "gives" },
  "when it is": { over: "near", ink: "words" },
  "a form already answered": { ink: "done" },
  "a member's own words, cut short": { over: "near", lines: "three" },
};

/** What a card's type line says after it, in its own color. */
export const cardTypeStates: Record<
  string,
  { children: string; state: CardState }
> = {
  "approved hours": {
    children: "Service hours",
    state: { words: "Approved", ink: "good" },
  },
  "rejected hours": {
    children: "Service hours",
    state: { words: "Rejected", ink: "bad" },
  },
  "hours still waiting": {
    children: "Service hours",
    state: { words: "Pending review", ink: "warn" },
  },
};

/** Every sentence a card says about what someone did. */
export const cardSentenceStates: Record<string, CardSentenceProps> = {
  "points granted": {
    says: [
      { words: "Jordan Hale" },
      { words: "granted", ink: "quiet" },
      { words: "+5 points", ink: "good" },
      { words: "to", ink: "quiet" },
      { words: "Maya Kim" },
    ],
  },
  "points deducted": {
    says: [
      { words: "Jordan Hale" },
      { words: "deducted", ink: "quiet" },
      { words: "\u22123 points", ink: "bad" },
      { words: "from", ink: "quiet" },
      { words: "Theo Park" },
    ],
  },
};

type ThingPart =
  "frame" | "thing" | "mark" | "words" | "type" | "title" | "line";
/** Every way something shared reads, by who is reading. */
export const cardThingStates: Record<
  string,
  { props: Omit<CardThingProps, "end">; draws: ThingPart[] }
> = {
  "a document this reader can open": {
    props: {
      symbol: "document",
      read: "ok",
      type: "Document",
      title: "Winter budget",
      line: "In Finance",
    },
    draws: ["frame", "thing", "mark", "words", "type", "title", "line"],
  },
  "one being read for the first time": {
    props: {
      symbol: "document",
      read: "loading",
      coming: true,
      type: "Document",
      title: "Document",
    },
    draws: ["frame", "thing", "mark", "words", "type"],
  },
  "one that couldn't be read": {
    props: { symbol: "document", read: "loading", title: "Document" },
    draws: ["frame", "thing", "mark", "words", "title"],
  },
  "one this reader can't open": {
    props: {
      symbol: "lock",
      read: "hidden",
      title: "Private event",
      line: "You aren't invited to this one",
    },
    draws: ["frame", "thing", "mark", "words", "title", "line"],
  },
  "one that is gone": {
    props: { symbol: "document", read: "removed", title: "Removed document" },
    draws: ["frame", "thing", "mark", "words", "title"],
  },
};
