"use client";

import {
  FORWARDED_LABEL,
  FORWARDED_ORIGINAL_DELETED,
  forwardedAttachmentLabel,
} from "@repo/chat-core/forwarded";
import type { ForwardedFrom } from "@repo/chat-core/types";
import type { ReactNode } from "react";
import { formatRelativeDayTime } from "@repo/formatting";
import { EmojiText } from "../ui/emoji";
import { MessageBody } from "./message-body";

/** What a forwarded copy's card names beyond the copy itself. */
export type ForwardedFacts = {
  /**
   * The placeholder for a copy the viewer's block list hides
   * (`hiddenForwardedText`): nothing its author wrote is drawn.
   */
  hidden: string | null;
  /** Who wrote the original, as the roster names them. */
  author: string;
  /**
   * The channel it came from, where the viewer's channel list holds it and
   * it isn't a direct conversation; else `null`.
   */
  channel: string | null;
};

const NO_CHIPS = () => false;

/**
 * A forwarded message's card (#4864, `spec/behavior/chat/README.md`
 * § Forward), the new look's port of today's `ForwardedCard`: "Forwarded",
 * who wrote the original and when, the channel it came from, its words, its
 * GIF and how many files it carried, as one raised block with a rule on its
 * left, the way Slack and Discord carry a shared message into a row. A copy
 * whose original was deleted says so; one the viewer's block list hides
 * says only that.
 */
export function ForwardedCard({
  forwarded,
  facts,
  gif,
}: {
  forwarded: ForwardedFrom;
  facts: ForwardedFacts;
  /** Draws the original's GIF, as the row draws its own. */
  gif: (gif: NonNullable<ForwardedFrom["gif"]>) => ReactNode;
}) {
  const placeholder = forwarded.deleted
    ? FORWARDED_ORIGINAL_DELETED
    : facts.hidden;
  const when = formatRelativeDayTime(forwarded.created_at);
  const files = forwardedAttachmentLabel(forwarded.attachment_count);
  const text = forwarded.content.trim() ? forwarded.content : null;
  return (
    <div
      data-slot="forwarded-card"
      className="fr:mt-1 fr:max-w-full fr:min-w-0 fr:rounded-control fr:border-l-2 fr:border-line-strong fr:bg-float fr:px-3 fr:py-1.5"
    >
      <div className="fr:text-small fr:font-semibold fr:text-text-muted">
        {FORWARDED_LABEL}
      </div>
      {placeholder !== null ? (
        <div className="fr:text-small fr:text-text-faint fr:italic">
          {placeholder}
        </div>
      ) : (
        <>
          <div className="fr:flex fr:min-w-0 fr:flex-wrap fr:items-baseline fr:gap-x-2">
            <span className="fr:min-w-0 fr:truncate fr:text-meta fr:font-semibold fr:text-text">
              <EmojiText text={facts.author} />
            </span>
            {when ? (
              <time
                dateTime={forwarded.created_at}
                className="fr:shrink-0 fr:text-small fr:text-text-faint"
              >
                {when}
              </time>
            ) : null}
            {facts.channel ? (
              <span className="fr:min-w-0 fr:truncate fr:text-small fr:text-text-faint">
                · in #{facts.channel}
              </span>
            ) : null}
          </div>
          {text ? (
            <div className="fr:text-body fr:break-words fr:whitespace-pre-wrap fr:text-text">
              <MessageBody content={text} chips={NO_CHIPS} />
            </div>
          ) : null}
          {forwarded.gif ? gif(forwarded.gif) : null}
          {files ? (
            <div className="fr:mt-0.5 fr:text-small fr:text-text-faint">
              {files}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
