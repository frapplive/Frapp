"use client";

import { useState } from "react";
import type {
  RushBidVoteNameView,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { RUSH_BID_COLOUR } from "@repo/hooks/rush-people";
import type { RushBidVoteAnswer } from "@repo/validation";
import { ProspectCard } from "@repo/ui/web/prospect";
import { AnswerPills } from "../ui/answer-pills";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";
import { EmptyLine } from "../ui/states";
import { S } from "../ui/symbol";
import { BidVoteNamesPopover } from "./bid-vote-names";
import { BidVoteActionButton, type TakeBidVoteAction } from "./bid-vote-stage";

/**
 * Everybody in a vote, a card each (#7674): the viewer's answers, where each
 * can be changed, how many have voted to whoever runs it, and what came of
 * each once voting is over.
 */
export function BidVoteList({
  view: { names, heading, actions },
  stacked,
  hold,
  onAnswer,
  onTake,
}: {
  view: RushBidVoteView;
  /** No room beside the name: its answers go under it. */
  stacked: boolean;
  hold: string | null;
  onAnswer: (name: RushBidVoteNameView, answer: RushBidVoteAnswer) => void;
  onTake: TakeBidVoteAction;
}) {
  const [asked, setAsked] = useState(false);
  if (names.length === 0) return <EmptyLine>{WORDS.noNames}</EmptyLine>;
  const counted = names.some((name) => name.split && name.hushed);
  return (
    <div className="fr:mx-auto fr:flex fr:w-full fr:max-w-ask-column fr:flex-col fr:gap-4">
      {heading.title !== WORDS.title || heading.line || counted ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-4 fr:gap-y-2">
          <div className="fr:min-w-0 fr:flex-1">
            {/* The page has its own name over this already. */}
            {heading.title === WORDS.title ? null : (
              <h2 className="fr:m-0 fr:text-display">{heading.title}</h2>
            )}
            {heading.line ? (
              <p className="fr:m-0 fr:text-body fr:text-text-muted">
                {heading.line}
              </p>
            ) : null}
          </div>
          {counted ? (
            <Button
              size="small"
              track="Bid vote: show the count"
              aria-expanded={asked}
              onClick={() => setAsked(!asked)}
            >
              <S.lock aria-hidden="true" className="fr:size-icon-small" />
              {asked ? WORDS.hideCount : WORDS.showCount}
            </Button>
          ) : null}
        </div>
      ) : null}
      <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2.5 fr:p-0">
        {names.map((name) => {
          const { split, pills } = name;
          const says = [
            name.line,
            split && (asked || !name.hushed) ? split.line : null,
          ];
          const answers = pills ? (
            <AnswerPills
              key={name.key}
              label={WORDS.yourVoteOn(name.name)}
              track={RUSH_BID_VOTE_ANSWER_TRACK}
              options={pills}
              onPick={(picked) => onAnswer(name, picked)}
            />
          ) : null;
          return (
            <li key={name.nameId} className="fr:flex fr:flex-col fr:gap-2">
              <ProspectCard
                initials={name.initials}
                color={RUSH_BID_COLOUR}
                name={name.name}
                line={says.filter(Boolean).join(". ") || null}
                end={
                  answers ? (
                    stacked ? null : (
                      answers
                    )
                  ) : name.opensNames ? (
                    <BidVoteNamesPopover
                      nameId={name.nameId}
                      align="end"
                      trigger={
                        <IconButton size="small" label={WORDS.whoVoted}>
                          <S.people aria-hidden="true" />
                        </IconButton>
                      }
                    />
                  ) : null
                }
              />
              {stacked ? answers : null}
            </li>
          );
        })}
      </ul>
      {actions.length > 0 ? (
        // Where they don't fit on one line, the main one is on top.
        <div className="fr:flex fr:flex-row-reverse fr:flex-wrap fr:gap-2">
          {actions.map((action, at) => (
            <BidVoteActionButton
              key={action.key}
              action={action}
              main={at === 0}
              hold={hold}
              onTake={onTake}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
