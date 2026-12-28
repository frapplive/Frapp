"use client";

import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";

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
import {
  CardButtons,
  CardDone,
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import { Button } from "@repo/ui/web/button";
import { EmojiText } from "@repo/ui/web/emoji";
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
  const closed = isCardClosed(payload, now);
  const description = payload.description?.trim();
  const openForm = kit.openForm ?? null;
  const buttons = formCardButtons({
    answered: state,
    closed,
    confirmed,
    // Nothing in the audit log or an archived conversation is answered.
    takesAnswers: kit.act !== null,
    creator: isFormCreator(message, kit.viewerId),
  });

  return (
    <ChatCard>
      <CardType>
        {closed
          ? CHAT_CARD_WORDS.typed(MORE_CARD_WORDS.form, CHAT_CARD_WORDS.closed)
          : MORE_CARD_WORDS.form}
      </CardType>
      <CardTitle text={payload.title} />
      {description ? (
        <CardLine over="near" lines="three">
          <EmojiText text={description} />
        </CardLine>
      ) : null}
      <CardLine over="near">
        {cardFacts(
          formQuestionCountLine(payload),
          // "Closed" is the type line's already.
          closed ? null : formDeadlineLine(payload, now),
        )}
      </CardLine>
      {answered ? <CardDone>{MORE_CARD_WORDS.formAnswered}</CardDone> : null}
      {openForm ? (
        <CardButtons>
          <Button
            label={buttons.fill.label}
            track="form-card: fill label"
            size="small"
            unmet={buttons.fill.unmet}
            onClick={() => openForm(message, "fill")}
          />
          {buttons.responses ? (
            <Button
              label={buttons.responses.label}
              track="form-card: responses label"
              size="small"
              unmet={buttons.responses.unmet}
              onClick={() => openForm(message, "responses")}
            />
          ) : null}
        </CardButtons>
      ) : null}
    </ChatCard>
  );
}
