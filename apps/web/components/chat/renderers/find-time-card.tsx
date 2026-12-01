"use client";

import { useMemo, useRef } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EYEBROW, MESSAGE_CARD } from "../chip";
import { useScheduleFindTime } from "../find-time-schedule";
import { eventDeepLink } from "@/lib/events/event-links";
import { cn } from "@/lib/utils";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  CLOSE_FIND_TIME_LABEL,
  FIND_TIME_ACTION_TYPE,
  FIND_TIME_ANSWER_LABELS,
  FIND_TIME_ANSWERS,
  SCHEDULE_FIND_TIME_LABEL,
  VIEW_SCHEDULED_EVENT_LABEL,
  canAnswerFindTime,
  canScheduleFindTime,
  castAvailability,
  findTimeAnswerSpoken,
  findTimeCountsLine,
  findTimeEyebrow,
  findTimeFooter,
  findTimeLeadLine,
  findTimeNamesLine,
  findTimeOptionLabel,
  findTimeZoneLine,
  readFindTimePayload,
  scheduledFindTimeOption,
  tallyFindTime,
  type FindTimeAnswer,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import { canCloseCard } from "@repo/chat-core/card-closing";
import {
  actorLabel,
  useMyPermissions,
  useNow,
  type NameResolver,
} from "@repo/hooks";
import { can, canAll, EVENT_CREATE_PERMISSIONS } from "@repo/validation";

interface FindTimeCardProps {
  message: ChatMessage;
  /** Known, never `null`: see `MessageRendererProps.viewerId`. */
  viewerId: string;
  /** The row's roster lookup, for the names under each time. */
  nameFor: NameResolver;
  /** Confirmed cards can be answered; pending optimistic rows cannot. */
  isConfirmed: boolean;
  onAnswer: (
    messageId: string,
    actionType: string,
    payload: Record<string, unknown>,
  ) => void;
  /**
   * Close, offered to the card's creator or a `channels:manage` holder while
   * it is open (`canCloseCard`). The caller confirms first (`ChatShell`).
   */
  onCloseCard?: (messageId: string, kind: "find_time") => void;
}

/**
 * A Find a time card (`kind: "find_time"`, #6335), as Doodle and Calendly's
 * meeting polls draw one: the proposed times in the viewer's own zone, each
 * with its counts, a Yes / If needed / No answer (the viewer's filled with the
 * accent, as a voted poll option is; a second tap takes it back), and who gave
 * each answer by name, as the sign-up card names its holders. The organizer
 * closes it early or **Schedule**s a time, which opens New event filled in
 * (`useScheduleFindTime`); once the event is made the card marks that time
 * and links to it. Reading, counting and the words are
 * `@repo/chat-core/find-times`, shared with the phone's card.
 */
export function FindTimeCard({
  message,
  viewerId,
  nameFor,
  isConfirmed,
  onAnswer,
  onCloseCard,
}: FindTimeCardProps) {
  const payload = useMemo(() => readFindTimePayload(message), [message]);
  const tally = useMemo(
    () => (payload ? tallyFindTime(message, payload, viewerId) : null),
    [message, payload, viewerId],
  );
  // The last tap, until the card catches up (`castAvailability`).
  const pending = useRef<PendingFindTimeAnswers | null>(null);
  const now = useNow();
  const permissions = useMyPermissions().data?.permissions;
  const canManageChannels = can("channels:manage", permissions);
  const canCreateEvents = canAll([...EVENT_CREATE_PERMISSIONS], permissions);
  const schedule = useScheduleFindTime();

  if (!payload || !tally) {
    return (
      <div className="mt-1 rounded-lg border border-border bg-card p-4 text-base text-muted-foreground">
        Malformed Find a time · {message.content}
      </div>
    );
  }

  // `!viewerId`, not `!== null`, for the reason the poll card gives.
  const canAnswer =
    isConfirmed && !!viewerId && canAnswerFindTime(message, payload, now);
  const showClose =
    !!onCloseCard &&
    canCloseCard(message, payload, viewerId, now, canManageChannels);
  const showSchedule =
    !!schedule &&
    canScheduleFindTime(
      message,
      payload,
      viewerId,
      canManageChannels,
      canCreateEvents,
    );
  const scheduled = scheduledFindTimeOption(payload);
  const lead = findTimeLeadLine(payload, tally);
  const nameOf = (userId: string) => actorLabel(userId, nameFor) ?? "A member";
  const answer = (optionId: string, value: FindTimeAnswer) => {
    if (!canAnswer) return;
    onAnswer(
      message.id,
      FIND_TIME_ACTION_TYPE,
      castAvailability(tally, pending, optionId, value),
    );
  };

  return (
    <Card className={MESSAGE_CARD}>
      <p className={cn(EYEBROW, "text-muted")}>
        {findTimeEyebrow(payload, now)}
      </p>
      <div className="mt-2 text-base font-bold">{payload.title}</div>
      {payload.note ? (
        <p className="mt-2 whitespace-pre-wrap text-caption text-muted-foreground">
          {payload.note}
        </p>
      ) : null}
      {lead ? (
        <p className="mt-2 text-caption text-foreground">{lead}</p>
      ) : null}
      <p className="mt-1 text-caption text-muted-foreground">
        {findTimeZoneLine(now)}
      </p>
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {payload.options.map((option) => {
          const label = findTimeOptionLabel(option, payload, now);
          const counts = tally.byOption[option.id];
          const mine = tally.mine[option.id];
          const isScheduled = scheduled?.id === option.id;
          return (
            <li key={option.id} className="py-2">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 break-words text-sm font-semibold">
                  {label}
                </p>
                {isScheduled ? (
                  <span className="flex shrink-0 items-center gap-1 text-caption font-semibold text-foreground">
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Scheduled
                  </span>
                ) : showSchedule ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto shrink-0 px-0"
                    aria-label={`${SCHEDULE_FIND_TIME_LABEL} ${label}`}
                    onClick={() => schedule?.(message, option.id)}
                  >
                    {SCHEDULE_FIND_TIME_LABEL}
                  </Button>
                ) : null}
              </div>
              <p className="text-caption text-muted-foreground">
                {findTimeCountsLine(counts)}
              </p>
              <div
                role="group"
                aria-label={`Your answer for ${label}`}
                className="mt-1.5 flex flex-wrap gap-1"
              >
                {FIND_TIME_ANSWERS.map((value) => {
                  const chosen = mine === value;
                  return (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      variant={chosen ? "default" : "secondary"}
                      disabled={!canAnswer}
                      // A closed card keeps the viewer's own answer legible,
                      // as a sign-up keeps a held slot; the rest dim.
                      className={chosen ? "disabled:opacity-100" : undefined}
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
                  <p
                    key={value}
                    className="mt-1 line-clamp-2 text-caption text-muted-foreground"
                  >
                    {FIND_TIME_ANSWER_LABELS[value]}:{" "}
                    {findTimeNamesLine(members, viewerId, nameOf)}
                  </p>
                );
              })}
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-caption text-muted-foreground">
          {findTimeFooter(payload, tally, now)}
        </p>
        {scheduled && payload.event_id ? (
          <Button asChild variant="link" size="sm" className="h-auto px-0">
            <Link href={eventDeepLink(payload.event_id)}>
              {VIEW_SCHEDULED_EVENT_LABEL}
            </Link>
          </Button>
        ) : showClose ? (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto px-0"
            onClick={() => onCloseCard?.(message.id, "find_time")}
          >
            {CLOSE_FIND_TIME_LABEL}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
