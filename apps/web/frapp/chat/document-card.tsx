"use client";

import { sharedRecordShown, useRecordMention } from "@repo/hooks";
import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { COMPOSER_CARD_WORDS, documentWebHref } from "@repo/validation";
import { ChatCard } from "@repo/ui/web/chat-card";
import { cn } from "../ui/cn";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { Symbol } from "@repo/ui/web/symbol";
/**
 * A document sent with Send in chat (#8187; the Send in chat design, Paul
 * 2026-12-17, board "The document card"). Each reader asks for its name
 * (`useRecordMention`), so the card reads as that reader may see it: the
 * name, its folder and Open to one who can open it; a lock and "Private
 * document" to one who can't, who never learns the name; "Removed document"
 * once it is gone. Sending it changed no one's access. The note the sender
 * typed is the row's, drawn with the card as any card's note is.
 */
export function DocumentCard({ payload }: { payload: SharedRecordPayload }) {
  const read = useRecordMention({ kind: "document", id: payload.record_id });
  const shown = sharedRecordShown("document", read.data);
  const ok = shown.state === "ok";
  const symbol = shown.state === "hidden" ? "lock" : "document";
  return (
    <ChatCard>
      <div
        data-document-card={shown.state}
        className="fr:flex fr:items-start fr:gap-2.5"
      >
        {/* The mark the waiting card wore (`WaitingCard`), a lock in its
            place for a reader who can't open it. */}
        <Symbol
          name={symbol}
          size="regular"
          className="fr:mt-0.5 fr:text-text-muted"
        />
        <div className="fr:min-w-0 fr:flex-1">
          {ok ? <CardType>{COMPOSER_CARD_WORDS.document}</CardType> : null}
          {ok ? (
            <CardTitle text={shown.title} />
          ) : (
            <p
              className={cn(
                "fr:m-0 fr:text-body fr:font-semibold",
                shown.state === "loading"
                  ? "fr:text-text-faint"
                  : "fr:text-text-muted",
              )}
            >
              {shown.title}
            </p>
          )}
          {shown.line ? (
            <CardLine className="fr:truncate">{shown.line}</CardLine>
          ) : null}
        </div>
        {ok ? (
          <div className="fr:self-center">
            <CardLink href={documentWebHref(payload.record_id)}>
              {COMPOSER_CARD_WORDS.openDocument}
            </CardLink>
          </div>
        ) : null}
      </div>
    </ChatCard>
  );
}
