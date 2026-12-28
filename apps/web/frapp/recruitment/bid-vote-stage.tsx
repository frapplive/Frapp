"use client";

import { useState, type ReactNode } from "react";
import type {
  RushBidVoteAction,
  RushBidVoteNameView,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import {
  useRushBidVoteAbout,
  type RushBidVoteFact,
} from "@repo/hooks/rush-bid-vote-about";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { RUSH_BID_COLOUR } from "@repo/hooks/rush-people";
import { RUSH_PROSPECT_WORDS } from "@repo/hooks/rush-prospect";
import type { RushBidVoteAnswer } from "@repo/validation";
import { Ballot, BallotSteps } from "@repo/ui/web/ballot";
import { Note } from "@repo/ui/web/note";
import { Button } from "@repo/ui/web/button";
import { Face } from "@repo/ui/web/face";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonWords } from "@repo/ui/web/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { BidVoteNames, BidVoteNamesPopover } from "./bid-vote-names";
import { AnswerPills } from "@repo/ui/web/answer-pills";

/** Presses a runner's control: the page asks first where the step says so. */
export type TakeBidVoteAction = (action: RushBidVoteAction) => void;

const FACT_SYMBOLS: Record<RushBidVoteFact["key"], SymbolName> = {
  met: "people",
  last: "phone",
};

/** One of a runner's controls. */
export function BidVoteActionButton({
  action,
  main = false,
  stage = false,
  hold,
  onTake,
}: {
  action: RushBidVoteAction;
  main?: boolean;
  /** Where the answers were, as large as they. */
  stage?: boolean;
  /** Why nothing can be changed in this chapter now, when it can't. */
  hold: string | null;
  onTake: TakeBidVoteAction;
}) {
  const why = hold ?? action.why;
  return (
    <div className={stage ? "fr:grow" : undefined}>
      <Button
        label={action.label}
        // Its words can hold a prospect's name.
        track={`Bid vote: ${action.key}`}
        variant={main ? "accent" : "quiet"}
        size={stage ? "stage" : "base"}
        wide={stage}
        unmet={why}
        pending={action.disabled && why === null}
        onClick={() => onTake(action)}
      />
    </div>
  );
}

/**
 * Somebody the chapter is voting on, on one card (#7674): what the viewer's
 * role reads of them on their own page, how many have voted in the room, and
 * what came of it. Under it is what the page asks: the viewer's answer, or a
 * runner's next step.
 */
export function BidVoteStage({
  view,
  name,
  large,
  hold,
  onAnswer,
  onTake,
}: {
  view: RushBidVoteView;
  name: RushBidVoteNameView;
  /** Its name at the size a room reads. */
  large: boolean;
  hold: string | null;
  onAnswer: (answer: RushBidVoteAnswer) => void;
  onTake: TakeBidVoteAction;
}) {
  const about = useRushBidVoteAbout({
    name,
    upNext: view.upNext,
    // What members wrote is for whoever reads it, not for a wall.
    hidden: view.onWall,
  });
  const count = useCount(name);
  const { showAll } = about;
  const asking = name.phase === "voting";
  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      {view.steps ? <BallotSteps {...view.steps} /> : null}
      {/* Always here, so a screen reader hears who is up and what came of it. */}
      <div role="status" className="fr:sr-only">
        {[name.name, name.outcome?.word].filter(Boolean).join(", ")}
      </div>
      <Ballot
        large={large}
        name={name.name}
        color={RUSH_BID_COLOUR}
        rating={name.rating}
        by={name.by}
        notes={
          about.loadingNotes ? (
            <Skeleton label={RUSH_PROSPECT_WORDS.loadingNotes}>
              <SkeletonWords width="long" />
              <SkeletonWords />
            </Skeleton>
          ) : about.notes.length > 0 ? (
            <>
              {about.notes.map((note) => (
                <Note
                  key={note.id}
                  face={
                    <Face
                      size="medium"
                      name={note.name}
                      src={note.src}
                      tint={note.tint}
                    />
                  }
                  name={note.name}
                  day={note.day}
                  words={note.words}
                  on="card"
                />
              ))}
              {showAll ? (
                <span>
                  <Button
                    label={showAll.label}
                    size="small"
                    track="Bid vote: all notes"
                    onClick={showAll.show}
                  />
                </span>
              ) : null}
            </>
          ) : null
        }
        facts={about.facts.map(({ key, words }) => ({
          key,
          words,
          symbol: <Symbol name={FACT_SYMBOLS[key]} />,
        }))}
        turnout={name.turnout}
        outcome={name.outcome}
        split={count.split}
        foot={count.foot}
      />
      {about.failed ? (
        <ErrorCard title={about.failed} onRetry={about.tryAgain} />
      ) : null}
      {/* The card grows as what is known of them comes, so what is pressed
          waits for it, and never moves from under a pointer. */}
      {about.loading ? null : (
        <>
          {name.pills ? (
            <AnswerPills
              size="stage"
              label={WORDS.yourVoteOn(name.name)}
              track={RUSH_BID_VOTE_ANSWER_TRACK}
              options={name.pills}
              onPick={onAnswer}
            />
          ) : null}
          {view.actions.length > 0 ? (
            // The main one at the right, and on top where they don't fit.
            <div className="fr:flex fr:flex-row-reverse fr:flex-wrap fr:justify-center fr:gap-2.5">
              {view.actions.map((action, at) => (
                <BidVoteActionButton
                  key={action.key}
                  action={action}
                  main={at === 0 && action.key !== "again"}
                  stage={!asking}
                  hold={hold}
                  onTake={onTake}
                />
              ))}
            </div>
          ) : null}
          {/* Once the count shows, a room may be reading it too. */}
          {view.rules && !count.shown ? (
            <p className="fr:m-0 fr:px-6 fr:text-center fr:text-label fr:text-balance fr:text-text-muted">
              {view.rules}
            </p>
          ) : null}
          {name.opensNames && !name.hushed ? (
            // Each tab has its count.
            <BidVoteNames
              key={name.key}
              nameId={name.nameId}
              className="fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
            />
          ) : null}
        </>
      )}
    </div>
  );
}

/**
 * How a settled name was voted on, for whoever may read it. What the room may
 * not read is asked for, on a page the room may be looking at.
 */
function useCount({
  key,
  nameId,
  split,
  opensNames,
  hushed,
}: RushBidVoteNameView): {
  split: RushBidVoteNameView["split"];
  foot: ReactNode;
  /** It is here because somebody asked for it. */
  shown: boolean;
} {
  const [asked, setAsked] = useState<string | null>(null);
  if (!split || !hushed) return { split, foot: null, shown: false };
  if (opensNames) {
    return {
      split: null,
      shown: false,
      foot: (
        <span>
          <BidVoteNamesPopover
            nameId={nameId}
            align="start"
            trigger={
              <Button
                label={WORDS.showWhoVoted}
                symbol="lock"
                size="small"
                track="Bid vote: show who voted"
              />
            }
          />
        </span>
      ),
    };
  }
  const shown = asked === key;
  return {
    split: shown ? split : null,
    shown,
    foot: (
      <span>
        <Button
          label={shown ? WORDS.hideCount : WORDS.showCount}
          symbol="lock"
          size="small"
          track="Bid vote: show the count"
          aria-expanded={shown}
          onClick={() => setAsked(shown ? null : key)}
        />
      </span>
    ),
  };
}
