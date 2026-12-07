"use client";

import { useId, useRef } from "react";
import { Check } from "lucide-react";
import { pollCardFacts } from "@repo/chat-core/card-lines";
import {
  castPollVote,
  pollCardVoting,
  pollOptionPercent,
  POLL_VOTE_ACTION_TYPE,
  type PendingPollPicks,
  type PollPayload,
} from "@repo/chat-core/polls";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { CHAT_CARD_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { LinkButton } from "../ui/section-header";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { useChapterModules } from "./chapter-modules";
import type { RowKit } from "./row-kit";

/**
 * Each option is a padded row pulled out by a margin as wide as its padding
 * (`-mx-2 px-2`), so its text lines up with the question while a hover or
 * press has room to show. It stretches with the group rather than taking
 * `w-full`, which would stop 8px short. The rows touch, and the group's
 * margin gives back the padding, so nothing on the card moves.
 */
const OPTION_CLASS =
  "fr:-mx-2 fr:flex fr:flex-col fr:self-stretch fr:gap-1 fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-2 fr:py-1 fr:text-left fr:font-sans fr:text-label fr:text-text";
/**
 * An option you can vote for answers the pointer with a faint fill, and a
 * stronger one while pressed, so it reads as pressable before the first
 * vote (Paul, 2026-12-07). Both fills are see-through, so the bar's track
 * still shows through them. The phone's `PollCard` draws the same press.
 */
const OPTION_OPEN_CLASS =
  "fr:cursor-pointer fr:hover:bg-fill-hover fr:active:bg-fill-active";
const OPTION_SHUT_CLASS = "fr:cursor-default";
/** Your pick fills solid, the rest at half strength (R6Cards). */
const FILL_MINE_CLASS = "fr:bg-text";
const FILL_OTHER_CLASS = "fr:bg-control-mark";

/**
 * A poll in a conversation (R6Cards): the question, one row per option with
 * its count and its share as a bar, your pick checked, and under them how
 * many of the conversation voted and when it closes. Pressing an option
 * votes for it, or on a poll that takes more than one, adds or takes it
 * back.
 *
 * As today's card: a vote isn't drawn ahead of the server, which answers
 * with the row (`useChatChannel().act`), and two quick presses on a
 * multi-choice poll build on each other (`castPollVote`). Nobody votes on a
 * closed poll, a message still sending, or while Polls is off for the
 * chapter (or not yet known to be on), which says why under the options.
 * The options are a group named by the question, so a screen reader hears
 * which poll an option belongs to.
 * Closing one early is a row in the message's menu (#6804), as R6Menu keeps
 * the rest there.
 */
export function PollCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: PollPayload;
  kit: RowKit;
}) {
  const now = useNow();
  const { pollsGate: gate, retry } = useChapterModules();
  // Two quick presses on a multi-choice poll, before the first is answered.
  const pending = useRef<PendingPollPicks | null>(null);
  const reasonId = useId();
  const questionId = useId();

  const act = kit.act;
  const { tally, canVote, reason } = pollCardVoting({
    message,
    payload,
    viewerId: kit.viewerId,
    gate,
    now,
    canAnswer: act !== null,
  });
  const mine = new Set(tally.myVotes);

  return (
    <CardShell>
      <CardType>{CHAT_CARD_WORDS.poll}</CardType>
      <CardTitle id={questionId} text={payload.question} />
      <div
        role="group"
        aria-labelledby={questionId}
        className="fr:my-1.5 fr:flex fr:flex-col"
      >
        {payload.options.map((option) => {
          const count = tally.byOption[option.id] ?? 0;
          const picked = mine.has(option.id);
          const share = pollOptionPercent(payload, tally, option.id);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={picked}
              aria-label={CHAT_CARD_WORDS.option(option.label, count)}
              aria-describedby={reason ? reasonId : undefined}
              disabled={!canVote}
              onClick={() =>
                act?.(
                  message,
                  POLL_VOTE_ACTION_TYPE,
                  castPollVote(payload, tally.myVotes, pending, option.id),
                )
              }
              className={cn(
                OPTION_CLASS,
                canVote ? OPTION_OPEN_CLASS : OPTION_SHUT_CLASS,
                FOCUS_CLASS,
              )}
            >
              <span className="fr:flex fr:items-center fr:gap-2.5">
                <span
                  className={cn(
                    "fr:flex fr:min-w-0 fr:flex-1 fr:items-center fr:gap-1.5 fr:break-words",
                    picked && "fr:font-semibold",
                  )}
                >
                  <EmojiText text={option.label} />
                  {picked ? (
                    <Check
                      aria-hidden="true"
                      className="fr:size-icon-small fr:shrink-0"
                    />
                  ) : null}
                </span>
                <span className="fr:shrink-0 fr:text-text-muted fr:tabular-nums">
                  {count}
                </span>
              </span>
              <span className="fr:block fr:h-1 fr:overflow-hidden fr:rounded-bar fr:bg-fill-active">
                <span
                  className={cn(
                    "fr:block fr:h-full fr:rounded-bar",
                    picked ? FILL_MINE_CLASS : FILL_OTHER_CLASS,
                  )}
                  style={{ width: `${share}%` }}
                />
              </span>
            </button>
          );
        })}
      </div>
      <CardLine>{pollCardFacts(payload, tally, kit.memberCount, now)}</CardLine>
      {reason ? (
        <CardLine className="fr:mt-1">
          <span id={reasonId}>{reason}</span>
          {gate === "error" ? (
            <>
              {" "}
              <LinkButton size="meta" onClick={retry}>
                {CHAT_CARD_WORDS.retry}
              </LinkButton>
            </>
          ) : null}
        </CardLine>
      ) : null}
    </CardShell>
  );
}
