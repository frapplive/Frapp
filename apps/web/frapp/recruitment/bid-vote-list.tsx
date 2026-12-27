"use client";

import { useState } from "react";
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import type {
  RushBidVoteNameView,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import type { RushBidVoteAnswer } from "@repo/validation";
import { Rating } from "@repo/ui/web/rating";
import { AnswerPills } from "../ui/answer-pills";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { Group, Row } from "../ui/row";
import { EmptyLine } from "../ui/states";
import { StatusGlyph } from "../ui/status-symbol";
import { S } from "../ui/symbol";
import { BidVoteNamesPopover } from "./bid-vote-names";
import {
  BID_VOTE_GLYPHS,
  BidVoteActionButton,
  BidVoteChips,
  HushedToggle,
  type TakeBidVoteAction,
} from "./bid-vote-stage";

/**
 * A vote with several names, answered down the list (#7674): each name with
 * its rating and the viewer's answers, and what came of it once voting is
 * over.
 */
export function BidVoteList({
  view,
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
  if (view.names.length === 0) return <EmptyLine>{WORDS.noNames}</EmptyLine>;
  // Beside the name every row draws the same columns, so each one lines up.
  const rated = view.names.some((name) => name.rating);
  const answering = view.names.some((name) => name.pills);
  return (
    <div className="fr:mx-auto fr:flex fr:w-full fr:max-w-dialog-split fr:flex-col fr:gap-4">
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <BidVoteChips chips={view.chips} />
        {view.names.some((name) => name.count && name.hushed) ? (
          <span className={cn("fr:flex", !stacked && "fr:ml-auto")}>
            <HushedToggle shown={asked} onChange={setAsked} />
          </span>
        ) : null}
      </div>
      <Group>
        {view.names.map((name) => {
          const rating = name.rating ? (
            <span className="fr:text-meta fr:text-text-muted">
              <Rating
                on="row"
                average={name.rating.average}
                label={RUSH_BOARD_WORDS.rating(name.rating.average)}
              />
            </span>
          ) : null;
          const answer = name.pills ? (
            <AnswerPills
              key={name.key}
              label={WORDS.yourVoteOn(name.name)}
              track={RUSH_BID_VOTE_ANSWER_TRACK}
              options={name.pills}
              onPick={(picked) => onAnswer(name, picked)}
            />
          ) : (
            <Result name={name} />
          );
          // Beside the answers of whoever runs it; with none, it is the result.
          const turnout =
            name.pills && name.line ? (
              <span className="fr:text-label fr:text-text-muted fr:tabular-nums">
                {name.line}
              </span>
            ) : null;
          // How it was voted on, for whoever may read it, or how few did.
          const told =
            name.phase === "short"
              ? name.turnout
              : asked || !name.hushed
                ? name.count
                : null;
          const count = told ? (
            <span className="fr:text-label fr:text-text-muted fr:tabular-nums">
              {told.line}
            </span>
          ) : null;
          const people = name.opensNames ? (
            <BidVoteNamesPopover
              nameId={name.nameId}
              align="end"
              trigger={
                <IconButton size="small" label={WORDS.whoVoted}>
                  <S.people aria-hidden="true" />
                </IconButton>
              }
            />
          ) : null;
          return (
            <Row
              key={name.nameId}
              lead={<Face size="medium" name={name.name} />}
              title={name.name}
              meta={name.meta.join(" · ") || undefined}
              wrap={stacked}
              underLead
              under={
                stacked ? (
                  <div className="fr:flex fr:items-center fr:gap-3">
                    <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-wrap fr:items-center fr:gap-x-3 fr:gap-y-1">
                      {answer}
                      {turnout}
                      {count}
                    </div>
                    {people}
                  </div>
                ) : undefined
              }
              trailing={
                stacked ? (
                  rating
                ) : (
                  <span className="fr:flex fr:items-center fr:gap-4">
                    {count || people ? (
                      <span className="fr:flex fr:items-center fr:gap-1.5">
                        {count}
                        {people}
                      </span>
                    ) : null}
                    {turnout}
                    {rated ? (
                      <span className="fr:flex fr:min-w-10 fr:justify-end">
                        {rating}
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "fr:flex fr:justify-end",
                        answering
                          ? "fr:min-w-answer-column"
                          : "fr:min-w-progress-figure",
                      )}
                    >
                      {answer}
                    </span>
                  </span>
                )
              }
            />
          );
        })}
      </Group>
      {view.actions.length > 0 ? (
        // Where they don't fit on one line, the main one is on top.
        <div className="fr:flex fr:flex-wrap-reverse fr:justify-end fr:gap-2">
          {[...view.actions].reverse().map((action) => (
            <BidVoteActionButton
              key={action.key}
              action={action}
              main={action === view.actions[0]}
              hold={hold}
              onTake={onTake}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** What a row says where it has no answers to press. */
function Result({ name }: { name: RushBidVoteNameView }) {
  const glyph = BID_VOTE_GLYPHS[name.phase];
  return name.line ? (
    <span className="fr:flex fr:items-center fr:gap-1.5 fr:text-label fr:font-medium">
      {name.line}
      {glyph ? <StatusGlyph status={glyph} /> : null}
    </span>
  ) : null;
}
