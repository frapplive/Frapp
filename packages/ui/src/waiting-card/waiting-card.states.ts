import type { ComposerCard } from "@repo/chat-core/composer-card";
import type { WaitingCardProps } from "./waiting-card.model";

const card = (
  kind: ComposerCard["kind"],
  face: ComposerCard["face"],
  made = true,
): ComposerCard => ({
  kind,
  made,
  recordId: null,
  face,
  send: { via: "shareTask", taskId: "t1" },
});

const poll = card("poll", {
  type: "Poll",
  title: "Which weekend?",
  meta: "Closes tonight",
  options: ["The 5th", "The 12th"],
});

/** Every state it can be in, and what it shows and says. */
export const waitingCardStates: Record<
  string,
  {
    props: Pick<WaitingCardProps, "card" | "sending" | "warn">;
    says: string[];
    /** The names of the symbols it draws, the two buttons' among them. */
    symbols: string[];
    striped?: true;
  }
> = {
  "a poll the plus made": {
    props: { card: poll, sending: false },
    says: ["Poll", "Which weekend?", "The 5th", "The 12th", "Closes tonight"],
    symbols: ["edit", "close"],
  },
  "one on its way with Send": {
    props: { card: poll, sending: true },
    says: ["Poll", "Which weekend?", "The 5th", "The 12th", "Closes tonight"],
    symbols: ["edit", "close"],
  },
  "an event some here aren't invited to": {
    props: {
      card: card(
        "event",
        {
          type: "Event · Social",
          title: "Lake day",
          meta: "Saturday at noon",
          colour: "coral",
        },
        false,
      ),
      sending: false,
      warn: {
        line: "Jordan isn't invited",
        action: { label: "Invite", onPress: () => undefined },
      },
    },
    says: [
      "Event · Social",
      "Lake day",
      "Saturday at noon",
      "Jordan isn't invited",
      "Invite",
    ],
    symbols: ["opens", "close", "lock"],
    striped: true,
  },
  "a document some here can't open": {
    props: {
      card: card(
        "document",
        { type: "Document", title: "Bylaws", meta: "", mark: "document" },
        false,
      ),
      sending: false,
      warn: { line: "2 of 30 here can't open this" },
    },
    says: ["Document", "Bylaws", "2 of 30 here can't open this"],
    symbols: ["document", "opens", "close", "lock"],
  },
};
