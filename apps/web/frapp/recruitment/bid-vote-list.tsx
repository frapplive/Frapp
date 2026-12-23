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
import { AnswerPills } from "../ui/answer-pills";
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { Group, Row } from "../ui/row";
import { StarFigure } from "../ui/stars";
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
  return (
    <div className="fr:mx-auto fr:flex fr:w-full fr:max-w-dialog-split fr:flex-col fr:gap-4">
      <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
        <BidVoteChips chips={view.chips} />
        {view.names.some((name) => name.count && name.hushed) ? (
          <span className="fr:ml-auto fr:flex">
            <HushedToggle shown={asked} onChange={setAsked} />
          </span>
        ) : null}
      </div>
      <Group>
        {view.names.map((name) => {
          const rating = name.rating ? (
            <span className="fr:text-meta fr:text-text-muted">
              <StarFigure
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
          const voted = <Voted name={name} counted={asked || !name.hushed} />;
          return (
            <Row
              key={name.nameId}
              lead={<Face size="medium" name={name.name} />}
              title={name.name}
              meta={name.meta.join(" · ") || undefined}
              wrap={stacked}
              under={
                stacked ? (
                  <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-3 fr:gap-y-1">
                    {answer}
                    {turnout}
                    {voted}
                  </div>
                ) : undefined
              }
              trailing={
                stacked ? (
                  rating
                ) : (
                  <span className="fr:flex fr:items-center fr:gap-4">
                    {voted}
                    {turnout}
                    {rating}
                    {/* A column, so the ratings before it line up. */}
                    <span className="fr:flex fr:min-w-progress-figure fr:justify-end">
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
        <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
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

/** How a settled name was voted on, for whoever may read it. */
function Voted({
  name,
  counted,
}: {
  name: RushBidVoteNameView;
  /** Its count is shown, to a viewer who has one. */
  counted: boolean;
}) {
  const count = counted ? name.count : null;
  if (!count && !name.opensNames) return null;
  return (
    <span className="fr:flex fr:items-center fr:gap-1.5 fr:text-label">
      {count ? (
        <span className="fr:text-text-muted fr:tabular-nums">{count.line}</span>
      ) : null}
      {name.opensNames ? (
        <BidVoteNamesPopover
          nameId={name.nameId}
          align="end"
          trigger={
            <IconButton size="small" label={WORDS.whoVoted}>
              <S.people aria-hidden="true" />
            </IconButton>
          }
        />
      ) : null}
    </span>
  );
}
