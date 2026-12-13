"use client";

import { MORE_CARD_WORDS } from "@repo/validation";

import { Check } from "lucide-react";
import { cardFacts } from "@repo/chat-core/card-lines";
import {
  formAnsweredState,
  formDeadlineLine,
  formQuestionCountLine,
  type FormPayload,
} from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { useOwnFormResponse } from "@repo/hooks/own-form-response";
import { EmojiText } from "../ui/emoji";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";

/**
 * A form posted in a conversation (#3926 step 3, #7590): Form, its title and
 * description, how many questions it asks and when it closes (or Closed),
 * and whether the viewer has sent their answers, which is their own read of
 * the form-response route, as today's card reads it. The answers are never
 * on the card. Closing it early isn't in the new look yet (#7590).
 */
export function FormCard({
  message,
  payload,
}: {
  message: ChatMessage;
  payload: FormPayload;
}) {
  const now = useNow();
  // A message still sending has no form to have answered yet.
  const own = useOwnFormResponse(message.id, message._status === "confirmed");
  const answered = formAnsweredState(own.data) === true;
  const description = payload.description?.trim();

  return (
    <CardShell>
      <CardType>{MORE_CARD_WORDS.form}</CardType>
      <CardTitle text={payload.title} />
      {description ? (
        <CardLine className="fr:mt-1 fr:line-clamp-3 fr:whitespace-pre-wrap fr:break-words">
          <EmojiText text={description} />
        </CardLine>
      ) : null}
      <CardLine className="fr:mt-1">
        {cardFacts(
          formQuestionCountLine(payload),
          formDeadlineLine(payload, now),
        )}
      </CardLine>
      {answered ? (
        <CardLine className="fr:mt-1.5 fr:flex fr:items-center fr:gap-1 fr:font-semibold fr:text-text">
          <Check aria-hidden="true" className="fr:size-icon-small" />
          {MORE_CARD_WORDS.formAnswered}
        </CardLine>
      ) : null}
      {/* #7590 part 3b: Fill and Responses open the form screens */}
    </CardShell>
  );
}
