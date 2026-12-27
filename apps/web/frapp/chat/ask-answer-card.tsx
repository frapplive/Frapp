"use client";

import { ASK_POST_COPY, type AskPostedAnswer } from "@repo/validation";
import type { ChatMessage } from "@repo/chat-core/types";
import { AskPostedBody } from "../ask/ask-posted-body";
import { EmojiText } from "@repo/ui/web/emoji";
import type { RowKit } from "./row-kit";

/**
 * A Frapp Intelligence answer its asker posted to the channel (#4713,
 * #7590). The row is Frapp's, so the row draws Frapp's name above it; this
 * draws who asked and what, then the answer as its asker saw it
 * (`AskPostedBody`). No frame: an answer is text to read, as it is in Ask,
 * and Slack and Discord both show an app's reply to a command as an
 * ordinary message under a line naming who ran it. The question is the
 * asker's words, drawn as plain text behind a rule and never as markdown,
 * so it can't pose as part of the answer.
 */
export function AskAnswerCard({
  message,
  posted,
  kit,
}: {
  message: ChatMessage;
  posted: AskPostedAnswer;
  kit: RowKit;
}) {
  const asker = kit.nameOf(posted.asked_by) || null;
  return (
    <div className="fr:mt-0.5 fr:flex fr:flex-col fr:gap-2">
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        <EmojiText text={ASK_POST_COPY.asked(asker)} />
      </p>
      <p className="fr:m-0 fr:border-l-2 fr:border-line-strong fr:pl-2.5 fr:text-label fr:break-words fr:whitespace-pre-wrap fr:text-text-muted">
        <EmojiText text={posted.question} />
      </p>
      <AskPostedBody text={message.content} posted={posted} askerName={asker} />
    </div>
  );
}
