"use client";

import { MORE_CARD_WORDS } from "@repo/validation";

import { isCardClosed } from "@repo/chat-core/card-closing";
import { cardFacts } from "@repo/chat-core/card-lines";
import { isFormCreator } from "@repo/chat-core/form-responses";
import {
  formAnsweredState,
  formCardButtons,
  formDeadlineLine,
  formQuestionCountLine,
  type FormPayload,
} from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { useOwnFormResponse } from "@repo/hooks/own-form-response";
import { ChatCard } from "@repo/ui/web/chat-card";
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { CardLine, CardTitle, CardType } from "../ui/message-card";
import { S } from "../ui/symbol";
import type { RowKit } from "./row-kit";

/**
 * A form posted in a conversation (#3926 step 3, #7590): Form, its title and
 * description, how many questions it asks and when it closes (or Closed),
 * and whether the viewer has sent their answers, which is their own read of
 * the form-response route, as today's card reads it. The answers are never
 * on the card.
 *
 * Its buttons open the form beside the conversation (`form-pages.tsx`,
 * #7590 part 3b), as today's card opens it over the chat: everyone's one
 * button (Open while their answers load, then Fill out or Edit your answers,
 * and View or View your answers once it is closed), and Responses for the
 * member who posted it, the only one the API shows them to. Which button
 * says what, and why one waits, is `formCardButtons`, the phone's too.
 */
export function FormCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: FormPayload;
  kit: RowKit;
}) {
  const now = useNow();
  // A message still sending has no form to have answered yet.
  const confirmed = message._status === "confirmed";
  const own = useOwnFormResponse(message.id, confirmed);
  const state = formAnsweredState(own.data);
  const answered = state === true;
  const description = payload.description?.trim();
  const openForm = kit.openForm ?? null;
  const buttons = formCardButtons({
    answered: state,
    closed: isCardClosed(payload, now),
    confirmed,
    // Nothing in the audit log or an archived conversation is answered.
    takesAnswers: kit.act !== null,
    creator: isFormCreator(message, kit.viewerId),
  });

  return (
    <ChatCard>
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
          <S.check aria-hidden="true" className="fr:size-icon-small" />
          {MORE_CARD_WORDS.formAnswered}
        </CardLine>
      ) : null}
      {openForm ? (
        <div className="fr:mt-2.5 fr:flex fr:flex-wrap fr:gap-2">
          <Button
            track="form-card: fill label"
            size="small"
            unmet={buttons.fill.unmet}
            onClick={() => openForm(message, "fill")}
          >
            {buttons.fill.label}
          </Button>
          {buttons.responses ? (
            <Button
              track="form-card: responses label"
              size="small"
              unmet={buttons.responses.unmet}
              onClick={() => openForm(message, "responses")}
            >
              {buttons.responses.label}
            </Button>
          ) : null}
        </div>
      ) : null}
    </ChatCard>
  );
}
