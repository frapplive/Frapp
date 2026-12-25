"use client";

import { useRef } from "react";
import {
  canAnswerFindTime,
  canScheduleFindTime,
  castAvailability,
  FIND_TIME_ACTION_TYPE,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
  findTimeAnswerSpoken,
  findTimeCountsLine,
  findTimeEyebrow,
  findTimeFooter,
  findTimeLeadLine,
  findTimeNamesLine,
  findTimeOptionLabel,
  findTimeZoneLine,
  SCHEDULE_FIND_TIME_LABEL,
  scheduleFindTimeSpoken,
  scheduledFindTimeOption,
  tallyFindTime,
  VIEW_SCHEDULED_EVENT_LABEL,
  type FindTimeAnswer,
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
import { ChatCard } from "@repo/ui/web/chat-card";
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { LinkButton } from "../ui/section-header";
import { S } from "../ui/symbol";
import type { RowKit } from "./row-kit";

/**
 * A Find a time card in a conversation (#6335, #7590), as Doodle and
 * Calendly's meeting polls draw one: the proposed times in the viewer's own
 * zone, each with its counts, a Yes / If needed / No answer (the viewer's in
 * the chapter's colour; a second press takes it back), and who gave each
 * answer by name. Once the organizer has made the event, the card marks
 * that time and links to it.
 *
 * Reading, counting and the words are `@repo/chat-core/find-times`, shared
 * with today's cards and the phone. Nothing is answered on a closed card, a
 * message still sending, or where nothing may be answered.
 *
 * Its organizer (its creator, or a `channels:manage` holder) whose role can
 * make events finds **Schedule** on each time until one is scheduled, open
 * or closed (`canScheduleFindTime`, today's rule): it opens New event
 * filled in from the card and that time (`kit.scheduleFindTime`), and once
 * the event is made the card is linked to it. Closing it early is its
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
  const viewerId = kit.viewerId;
  const tally = tallyFindTime(message, payload, viewerId);
  // The last press, until the card catches up (`castAvailability`).
  const pending = useRef<PendingFindTimeAnswers | null>(null);

  const act = kit.act;
  const permissions = useMyPermissions().data?.permissions;
  const canAnswer =
    act !== null && !!viewerId && canAnswerFindTime(message, payload, now);
  // Linking the event is a Close-level write, which a conversation that
  // takes no answers refuses after the event is made (#5388).
  const schedule = act !== null ? (kit.scheduleFindTime ?? null) : null;
  const showSchedule =
    !!schedule &&
    canScheduleFindTime(
      message,
      payload,
      viewerId,
      can("channels:manage", permissions),
      canAll(EVENT_CREATE_PERMISSIONS, permissions),
    );
  const scheduled = scheduledFindTimeOption(payload);
  const lead = findTimeLeadLine(payload, tally);
  const answer = (optionId: string, value: FindTimeAnswer) => {
    if (!canAnswer) return;
    act(
      message,
      FIND_TIME_ACTION_TYPE,
      castAvailability(tally, pending, optionId, value),
    );
  };

  return (
    <ChatCard>
      <CardType>{findTimeEyebrow(payload, now)}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine className="fr:mt-1 fr:whitespace-pre-wrap fr:break-words">
          <EmojiText text={payload.note} />
        </CardLine>
      ) : null}
      {lead ? (
        <CardLine className="fr:mt-1 fr:text-text">{lead}</CardLine>
      ) : null}
      <CardLine>{findTimeZoneLine(now)}</CardLine>
      <ul className="fr:m-0 fr:my-2 fr:flex fr:list-none fr:flex-col fr:divide-y fr:divide-line fr:border-y fr:border-line fr:p-0">
        {payload.options.map((option) => {
          const label = findTimeOptionLabel(option, payload, now);
          const counts = tally.byOption[option.id];
          const mine = tally.mine[option.id];
          return (
            <li
              key={option.id}
              className="fr:flex fr:flex-col fr:gap-1 fr:py-2"
            >
              <div className="fr:flex fr:items-start fr:justify-between fr:gap-2">
                <p className="fr:m-0 fr:min-w-0 fr:break-words fr:text-label fr:font-semibold fr:text-text">
                  {label}
                </p>
                {scheduled?.id === option.id ? (
                  <span className="fr:flex fr:shrink-0 fr:items-center fr:gap-1 fr:text-meta fr:font-semibold fr:text-text">
                    <S.check
                      aria-hidden="true"
                      className="fr:size-icon-small"
                    />
                    {MORE_CARD_WORDS.scheduled}
                  </span>
                ) : showSchedule ? (
                  <LinkButton
                    size="meta"
                    className="fr:shrink-0"
                    aria-label={scheduleFindTimeSpoken(label)}
                    onClick={() => schedule?.(message, option.id)}
                  >
                    {SCHEDULE_FIND_TIME_LABEL}
                  </LinkButton>
                ) : null}
              </div>
              <CardLine>{findTimeCountsLine(counts)}</CardLine>
              <div
                role="group"
                aria-label={MORE_CARD_WORDS.yourAnswerFor(label)}
                className="fr:flex fr:flex-wrap fr:gap-1.5"
              >
                {FIND_TIME_ANSWERS.map((value) => {
                  const chosen = mine === value;
                  return (
                    <Button
                      key={value}
                      size="small"
                      variant={chosen ? "quietOn" : "quiet"}
                      disabled={!canAnswer}
                      aria-pressed={chosen}
                      aria-label={findTimeAnswerSpoken(value, label, chosen)}
                      onClick={() => answer(option.id, value)}
                    >
                      {FIND_TIME_ANSWER_LABELS[value]}
                    </Button>
                  );
                })}
              </div>
              {FIND_TIME_ANSWERS.map((value) => {
                const members = counts?.[value] ?? [];
                if (members.length === 0) return null;
                return (
                  <CardLine key={value} className="fr:line-clamp-2">
                    <EmojiText
                      text={MORE_CARD_WORDS.answerNames(
                        FIND_TIME_ANSWER_LABELS[value],
                        findTimeNamesLine(members, viewerId, kit.nameOf),
                      )}
                    />
                  </CardLine>
                );
              })}
            </li>
          );
        })}
      </ul>
      <div className="fr:flex fr:items-center fr:gap-3">
        <CardLine className="fr:min-w-0 fr:flex-1">
          {findTimeFooter(payload, tally, now)}
        </CardLine>
        {scheduled && payload.event_id ? (
          <CardLink href={eventWebHref(payload.event_id)}>
            {VIEW_SCHEDULED_EVENT_LABEL}
          </CardLink>
        ) : null}
      </div>
    </ChatCard>
  );
}
