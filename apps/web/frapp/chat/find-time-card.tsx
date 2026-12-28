"use client";

import { useRef } from "react";
import {
  FIND_TIME_CARD_WORDS,
  findTimeCardView,
  findTimeNames,
  type FindTimeAsk,
} from "@repo/chat-core/find-time-card";
import {
  castAvailability,
  FIND_TIME_ACTION_TYPE,
  type FindTimePayload,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyPermissions, useNow } from "@repo/hooks";
import {
  can,
  canAll,
  EVENT_CREATE_PERMISSIONS,
  eventWebHref,
  MORE_CARD_WORDS,
} from "@repo/validation";
import {
  CardButtons,
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/web/chat-card";
import { Button } from "@repo/ui/web/button";
import { EmojiText } from "@repo/ui/web/emoji";
import { WordLink } from "@repo/ui/web/link-button";
import { TimeAnswers } from "@repo/ui/web/time-answers";
import type { RowKit } from "./row-kit";

/**
 * A Find a time card in a conversation (#6335, #9181): a row per proposed
 * time, each with Yes, If needed and No beside it, how many said each as a
 * line and a bar, and who said what when the time is pressed. A second press
 * on an answer takes it back.
 *
 * Once answers are in (everyone here has answered, or it closed) the card
 * becomes its event, or asks whoever posted it to make one: the time that
 * won, or a pick between the times left. Everything it says is
 * `findTimeCardView`, one with the phone's; making the event by hand opens
 * New event filled in (`kit.scheduleFindTime`). Closing it early is its
 * message menu's Close Find a time (`closableCardKind`).
 */
export function FindTimeCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: FindTimePayload;
  kit: RowKit;
}) {
  const now = useNow();
  const { act, viewerId, readerIds } = kit;
  const permissions = useMyPermissions().data?.permissions;
  // The last press, until the card catches up (`castAvailability`).
  const pending = useRef<PendingFindTimeAnswers | null>(null);
  const schedule = kit.scheduleFindTime ?? null;
  const view = findTimeCardView({
    message,
    payload,
    viewerId,
    readerIds,
    canAct: act !== null,
    canManageChannels: can("channels:manage", permissions),
    canCreateEvents:
      schedule !== null && canAll(EVENT_CREATE_PERMISSIONS, permissions),
    now,
  });
  const make = (optionId: string) => schedule?.(message, optionId);

  if (view.made) {
    return (
      <ChatCard>
        <CardType>{view.type}</CardType>
        <CardTitle text={payload.title} />
        <CardLine over="near" ink="words">
          {view.made.when}
        </CardLine>
        {view.made.counts ? <CardLine>{view.made.counts}</CardLine> : null}
        <CardButtons>
          <WordLink
            label={FIND_TIME_CARD_WORDS.viewEvent}
            href={eventWebHref(view.made.eventId)}
          />
        </CardButtons>
      </ChatCard>
    );
  }

  return (
    <ChatCard>
      <CardType>{view.type}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine>
          <EmojiText text={payload.note} />
        </CardLine>
      ) : null}
      <TimeAnswers
        facts={view.facts}
        rows={view.rows}
        canAnswer={view.canAnswer}
        onAnswer={(optionId, answer) =>
          act?.(
            message,
            FIND_TIME_ACTION_TYPE,
            castAvailability(view.tally, pending, optionId, answer),
          )
        }
        saidOf={(optionId) =>
          findTimeNames(
            view,
            optionId,
            readerIds,
            viewerId,
            (userId) => kit.nameOf(userId) || MORE_CARD_WORDS.aMember,
          )
        }
        onMake={make}
        foot={view.footer}
      />
      {view.ask ? <Ask ask={view.ask} onMake={make} /> : null}
    </ChatCard>
  );
}

/** What whoever posted it is asked once answers are in. */
function Ask({
  ask,
  onMake,
}: {
  ask: FindTimeAsk;
  onMake: (optionId: string) => void;
}) {
  return (
    <div className="fr:mt-2.5 fr:flex fr:flex-col fr:items-start fr:gap-2">
      {ask.kind === "make" ? (
        <Button
          label={FIND_TIME_CARD_WORDS.make}
          variant="main"
          size="small"
          onClick={() => onMake(ask.optionId)}
        />
      ) : (
        ask.times.map(({ optionId, label }) => (
          <Button
            label={label}
            key={optionId}
            size="small"
            track="find-time-card: pick"
            says={FIND_TIME_CARD_WORDS.makeAt(label)}
            onClick={() => onMake(optionId)}
          />
        ))
      )}
    </div>
  );
}
