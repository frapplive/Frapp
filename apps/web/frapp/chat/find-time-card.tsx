"use client";

import { useId, useRef, useState } from "react";
import {
  FIND_TIME_CARD_WORDS,
  findTimeCardView,
  findTimeNames,
  type FindTimeAsk,
  type FindTimeRow,
} from "@repo/chat-core/find-time-card";
import {
  castAvailability,
  FIND_TIME_ACTION_TYPE,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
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
import { AnswerMark } from "@repo/ui/web/answer-mark";
import { ChatCard } from "@repo/ui/web/chat-card";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS, REACH_CLASS } from "../ui/focus";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { pressAttributes } from "../ui/press-name";
import { ProgressBar } from "../ui/progress";
import { LinkButton } from "../ui/section-header";
import { S } from "../ui/symbol";
import type { RowKit } from "./row-kit";

/** The three answers' columns, the same under their headings and on a row. */
const ANSWERS_CLASS = "fr:flex fr:shrink-0 fr:gap-2";
/** What stands beside the answers goes over them in a narrow card. */
const BESIDE_ANSWERS_CLASS =
  "fr:flex fr:@max-answers-fold:flex-col fr:@max-answers-fold:items-stretch";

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
        <CardLine className="fr:mt-1">
          <span className="fr:text-text">{view.made.when}</span>
        </CardLine>
        {view.made.counts ? <CardLine>{view.made.counts}</CardLine> : null}
        <div className="fr:mt-2 fr:flex">
          <CardLink href={eventWebHref(view.made.eventId)}>
            {FIND_TIME_CARD_WORDS.viewEvent}
          </CardLink>
        </div>
      </ChatCard>
    );
  }

  return (
    <ChatCard>
      <CardType>{view.type}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine className="fr:whitespace-pre-wrap fr:break-words">
          <EmojiText text={payload.note} />
        </CardLine>
      ) : null}
      <div className="fr:@container">
        <div className={cn(BESIDE_ANSWERS_CLASS, "fr:items-end fr:gap-2.5")}>
          <CardLine className="fr:min-w-0 fr:flex-1">{view.facts}</CardLine>
          {/* Each button says its own answer to a screen reader. */}
          <div aria-hidden="true" className={ANSWERS_CLASS}>
            {FIND_TIME_ANSWERS.map((answer) => (
              <span
                key={answer}
                className="fr:flex fr:w-control-small fr:justify-center fr:text-caption fr:font-regular fr:whitespace-nowrap fr:text-text-muted"
              >
                {FIND_TIME_ANSWER_LABELS[answer]}
              </span>
            ))}
          </div>
        </div>
        <ul className="fr:m-0 fr:my-1.5 fr:flex fr:list-none fr:flex-col fr:divide-y fr:divide-line fr:border-b fr:border-line fr:p-0">
          {view.rows.map((row) => (
            <TimeRow
              key={row.id}
              row={row}
              canAnswer={view.canAnswer}
              onAnswer={(answer) =>
                act?.(
                  message,
                  FIND_TIME_ACTION_TYPE,
                  castAvailability(view.tally, pending, row.id, answer),
                )
              }
              names={() =>
                findTimeNames(
                  view,
                  row.id,
                  readerIds,
                  viewerId,
                  (userId) => kit.nameOf(userId) || MORE_CARD_WORDS.aMember,
                )
              }
              makeLabel={view.makeLabel}
              onMake={() => make(row.id)}
            />
          ))}
        </ul>
      </div>
      <CardLine>{view.footer}</CardLine>
      {view.ask ? <Ask ask={view.ask} onMake={make} /> : null}
    </ChatCard>
  );
}

/** One proposed time: what was said to it, and the viewer's own answer. */
function TimeRow({
  row,
  canAnswer,
  onAnswer,
  names,
  makeLabel,
  onMake,
}: {
  row: FindTimeRow;
  canAnswer: boolean;
  onAnswer: (answer: FindTimeAnswer) => void;
  /** Read once the row is open. */
  names: () => ReturnType<typeof findTimeNames>;
  makeLabel: string | null;
  onMake: () => void;
}) {
  const [open, setOpen] = useState(false);
  const saidId = useId();
  const Chevron = open ? S.collapse : S.expand;
  const lastWord = row.counts.lastIndexOf(" ") + 1;
  return (
    <li className="fr:flex fr:flex-col fr:py-1">
      <div className={cn(BESIDE_ANSWERS_CLASS, "fr:items-center fr:gap-1")}>
        <button
          type="button"
          {...pressAttributes("find-time-card: time")}
          aria-expanded={open}
          aria-controls={open ? saidId : undefined}
          onClick={() => setOpen(!open)}
          className={cn(
            "fr:-ml-2 fr:flex fr:min-w-0 fr:flex-1 fr:cursor-pointer fr:flex-col fr:rounded-chip fr:border-0 fr:bg-transparent fr:py-1 fr:pr-1 fr:pl-2 fr:text-left fr:font-sans fr:hover:bg-fill-hover fr:active:bg-fill-active",
            FOCUS_CLASS,
          )}
        >
          <span className="fr:text-label fr:font-semibold fr:text-text">
            {row.day}
          </span>
          {/* The chevron is on this line, so "Wednesday, December 30" fits. */}
          <span className="fr:text-meta fr:text-text-muted">
            <span className="fr:text-text">{row.time}</span> ·{" "}
            {row.counts.slice(0, lastWord)}
            {/* Kept with the last word, never on a line of its own. */}
            <span className="fr:whitespace-nowrap">
              {row.counts.slice(lastWord)}
              <Chevron
                aria-hidden="true"
                className="fr:ml-1 fr:inline fr:size-icon-small fr:align-text-bottom fr:text-text-faint"
              />
            </span>
          </span>
          <ProgressBar
            share={row.yesShare}
            fillClass="fr:bg-ok"
            then={{ share: row.maybeShare, fillClass: "fr:bg-warn" }}
            className="fr:mt-1 fr:self-stretch"
          />
        </button>
        <div role="group" aria-label={row.label} className={ANSWERS_CLASS}>
          {FIND_TIME_ANSWERS.map((answer) => (
            <button
              key={answer}
              type="button"
              {...pressAttributes("find-time-card: answer")}
              aria-pressed={row.mine === answer}
              aria-label={FIND_TIME_CARD_WORDS.answerFor(answer, row.label)}
              disabled={!canAnswer}
              onClick={() => onAnswer(answer)}
              className={cn(
                "fr:rounded-full fr:border-0 fr:bg-transparent fr:p-0",
                canAnswer
                  ? "fr:cursor-pointer fr:hover:bg-fill-hover fr:active:bg-fill-active"
                  : "fr:cursor-default",
                FOCUS_CLASS,
                REACH_CLASS,
              )}
            >
              <AnswerMark
                answer={answer}
                held={row.mine === answer}
                off={!canAnswer}
              />
            </button>
          ))}
        </div>
      </div>
      {open ? (
        <div
          id={saidId}
          className="fr:flex fr:flex-col fr:gap-1 fr:pt-1 fr:pb-1.5"
        >
          {names().map(({ label, names: who }) => (
            <CardLine key={label} className="fr:break-words">
              <span className="fr:font-semibold">{label}:</span>{" "}
              <EmojiText text={who} />
            </CardLine>
          ))}
          {makeLabel ? (
            <LinkButton
              size="meta"
              track="find-time-card: make"
              className="fr:mt-1 fr:self-start"
              onClick={onMake}
            >
              {makeLabel}
            </LinkButton>
          ) : null}
        </div>
      ) : null}
    </li>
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
          variant="main"
          size="small"
          onClick={() => onMake(ask.optionId)}
        >
          {FIND_TIME_CARD_WORDS.make}
        </Button>
      ) : (
        ask.times.map(({ optionId, label }) => (
          <Button
            key={optionId}
            size="small"
            track="find-time-card: pick"
            aria-label={FIND_TIME_CARD_WORDS.makeAt(label)}
            onClick={() => onMake(optionId)}
          >
            {label}
          </Button>
        ))
      )}
    </div>
  );
}
