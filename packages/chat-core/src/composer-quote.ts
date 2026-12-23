import {
  ASK_MENTION_NAME,
  ASK_POST_COPY,
  COMPOSER_WORDS,
} from "@repo/validation";
import type { ComposerTarget, ReplyAuthorLook } from "./composer-target";

/**
 * What the composer says about the message it is replying to, changing,
 * forwarding or posting, inside its box over the words (#8755), on web and
 * on the phone alike: the shells only draw it. A card waits as itself
 * (#8187), so it has none.
 */
export type ComposerQuote = {
  /** What Send will do with it: "Replying to", "Editing your message". */
  lead: string;
  /** Whose message it is, or the question an answer is to. */
  name: string | null;
  /** A reply's author as the sent quote will draw them (#8205). */
  author: ReplyAuthorLook | null;
  /** Its one line. An edit has none: its words are in the field. */
  line: string | null;
  /**
   * The name of the control that takes it back off. Always fixed wording:
   * its press is recorded under it (#8313).
   */
  remove: string;
};

export function composerQuote(
  target: Exclude<ComposerTarget, { kind: "card" }>,
): ComposerQuote {
  switch (target.kind) {
    case "reply":
      return {
        lead: COMPOSER_WORDS.replyingTo,
        name: target.name,
        author: target.author ?? null,
        line: target.text,
        remove: COMPOSER_WORDS.stopReplying,
      };
    case "edit":
      return {
        lead: COMPOSER_WORDS.editing,
        name: null,
        author: null,
        line: null,
        remove: COMPOSER_WORDS.stopEditing,
      };
    case "forward":
      return {
        lead:
          target.name === null
            ? COMPOSER_WORDS.forwarding
            : COMPOSER_WORDS.forwardingFrom,
        name: target.name,
        author: null,
        line: target.text,
        remove: COMPOSER_WORDS.stopForwarding,
      };
    case "ask":
      return {
        lead: `${ASK_MENTION_NAME} ·`,
        name: target.question,
        author: null,
        line: target.text,
        remove: ASK_POST_COPY.cancel,
      };
  }
}
