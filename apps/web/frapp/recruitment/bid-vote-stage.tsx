"use client";

import { useState } from "react";
import type {
  RushBidVoteAction,
  RushBidVoteChip,
  RushBidVoteNameView,
  RushBidVotePhase,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import type { RushBidVoteAnswer, StatusSymbolName } from "@repo/validation";
import { AnswerPills } from "../ui/answer-pills";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { ProgressBar } from "../ui/progress";
import { LinkButton } from "../ui/section-header";
import { Stars } from "../ui/stars";
import { StatusGlyph } from "../ui/status-symbol";
import { S, type SymbolIcon } from "../ui/symbol";
import { BidVoteNames, BidVoteNamesPopover } from "./bid-vote-names";

/** In a narrow page a name longer than this is drawn a step smaller. */
const LONG_NAME = 32;

/** Presses a runner's control: the page asks first where the step says so. */
export type TakeBidVoteAction = (action: RushBidVoteAction) => void;

/** The picture beside an outcome's word; the word alone where it has none. */
export const BID_VOTE_GLYPHS: Partial<
  Record<RushBidVotePhase, StatusSymbolName>
> = {
  short: "waiting",
  passed: "done",
  notPassed: "excused",
};

const CHIP_SYMBOLS: Record<
  NonNullable<RushBidVoteChip["symbol"]>,
  SymbolIcon
> = { lock: S.lock, people: S.people, clock: S.time };

/** The vote's rules: what it takes to pass, who sees who voted, until when. */
export function BidVoteChips({ chips }: { chips: RushBidVoteView["chips"] }) {
  return [chips.pass, chips.seenBy, chips.until].map((chip) => {
    if (!chip) return null;
    const Symbol = chip.symbol ? CHIP_SYMBOLS[chip.symbol] : null;
    return (
      <Chip
        key={chip.label}
        lead={
          Symbol ? (
            <Symbol aria-hidden="true" className="fr:size-icon-small" />
          ) : undefined
        }
      >
        {chip.label}
      </Chip>
    );
  });
}

/** One of a runner's controls. */
export function BidVoteActionButton({
  action,
  main = false,
  hold,
  onTake,
}: {
  action: RushBidVoteAction;
  main?: boolean;
  /** Why nothing can be changed in this chapter now, when it can't. */
  hold: string | null;
  onTake: TakeBidVoteAction;
}) {
  const why = hold ?? action.why;
  return (
    <Button
      // Its words can hold a prospect's name.
      track={`Bid vote: ${action.key}`}
      variant={main ? "main" : "quiet"}
      unmet={why}
      pending={action.disabled && why === null}
      onClick={() => onTake(action)}
    >
      {action.label}
    </Button>
  );
}

/**
 * Shows or hides what only a runner may read, on a page the room may be
 * looking at: quiet, with a lock.
 */
export function HushedToggle({
  shown,
  onChange,
}: {
  shown: boolean;
  onChange: (shown: boolean) => void;
}) {
  return (
    <LinkButton
      tone="quiet"
      track="Bid vote: show the count"
      aria-expanded={shown}
      onClick={() => onChange(!shown)}
      className={HUSHED_CLASS}
    >
      <S.lock aria-hidden="true" className="fr:size-icon-small" />
      {shown ? WORDS.hideCount : WORDS.showCount}
    </LinkButton>
  );
}

const HUSHED_CLASS = "fr:inline-flex fr:items-center fr:gap-2";

/**
 * One name, on the page's own (#7674): the face, the name large, what they
 * are known by and their rating. While it is voted on, how many have voted
 * against the quorum, then the viewer's answers or the runner's controls;
 * once it is over, what came of it and what a runner may do next.
 */
export function BidVoteStage({
  view,
  name,
  large,
  chips,
  steady,
  hold,
  onAnswer,
  onTake,
}: {
  view: RushBidVoteView;
  name: RushBidVoteNameView;
  /** Its name at the size a room reads. */
  large: boolean;
  /** The rules are drawn here, where the header has no room for them. */
  chips: boolean;
  /** Centred in the pane: as tall while they vote as once it is over, so nobody on the page moves. */
  steady: boolean;
  hold: string | null;
  onAnswer: (answer: RushBidVoteAnswer) => void;
  onTake: TakeBidVoteAction;
}) {
  const { turnout } = name;
  const glyph = BID_VOTE_GLYPHS[name.phase];
  return (
    <div className="fr:m-auto fr:flex fr:w-full fr:flex-col fr:items-center fr:text-center">
      <Face size="stage" name={name.name} />
      <h2
        className={cn(
          "fr:mx-0 fr:mt-5 fr:mb-0 fr:max-w-full fr:text-balance fr:wrap-break-word",
          large
            ? "fr:text-display-stage"
            : name.name.length > LONG_NAME
              ? "fr:text-display-small"
              : "fr:text-display-large",
        )}
      >
        {name.name}
      </h2>
      {name.meta.length > 0 ? (
        <p className="fr:mx-0 fr:mt-2 fr:mb-0 fr:text-body fr:text-text-muted">
          {name.meta.join(" · ")}
        </p>
      ) : null}
      {name.rating ? (
        <Stars {...name.rating} className="fr:mt-2 fr:text-body" />
      ) : null}
      {chips ? (
        <div className="fr:mt-4 fr:flex fr:flex-wrap fr:justify-center fr:gap-2">
          <BidVoteChips chips={view.chips} />
        </div>
      ) : null}

      <div
        className={cn(
          "fr:flex fr:w-full fr:flex-col fr:items-center",
          steady && "fr:min-h-stage-foot",
        )}
      >
        {/* Always here, so a screen reader hears the outcome as it lands. */}
        <div role="status">
          {name.outcome ? (
            <p className="fr:mx-0 fr:mt-8 fr:mb-0 fr:flex fr:items-center fr:gap-3 fr:text-heading">
              {glyph ? <StatusGlyph status={glyph} size="large" /> : null}
              {name.outcome}
            </p>
          ) : null}
        </div>
        {turnout ? (
          <div
            className={cn(
              "fr:w-member-card fr:max-w-full",
              name.outcome ? "fr:mt-4" : "fr:mt-7",
            )}
          >
            <ProgressBar
              size="thick"
              share={turnout.fill}
              fillClass={
                turnout.tone === "warn" ? "fr:bg-warn" : "fr:bg-accent-primary"
              }
              mark={{ share: turnout.mark, label: turnout.quorum }}
            />
            <p className="fr:mx-0 fr:mt-1.5 fr:mb-0 fr:text-body fr:font-semibold">
              <span className="fr:sr-only">{turnout.quorum}. </span>
              {turnout.line}
            </p>
          </div>
        ) : null}

        {name.pills ? (
          <AnswerPills
            size="stage"
            className="fr:mt-7"
            label={WORDS.yourVoteOn(name.name)}
            track={RUSH_BID_VOTE_ANSWER_TRACK}
            options={name.pills}
            onPick={onAnswer}
          />
        ) : null}
        {view.actions.length > 0 ? (
          <div
            className={cn(
              "fr:flex fr:flex-wrap fr:justify-center fr:gap-2",
              name.pills ? "fr:mt-4" : "fr:mt-7",
            )}
          >
            {view.actions.map((action, at) => (
              <BidVoteActionButton
                key={action.key}
                action={action}
                // Beside the viewer's own answers no control is the main one.
                main={at === 0 && !name.pills && action.key !== "again"}
                hold={hold}
                onTake={onTake}
              />
            ))}
          </div>
        ) : null}
        <Count name={name} />
      </div>
    </div>
  );
}

/**
 * How a settled name was voted on, for whoever may read it: who gave each
 * answer, or the count alone. What the room may not read opens from a link,
 * and nothing on the page moves as it does.
 */
function Count({ name }: { name: RushBidVoteNameView }) {
  const [asked, setAsked] = useState(false);
  if (name.opensNames) {
    return name.hushed ? (
      <div className="fr:mt-5">
        <BidVoteNamesPopover
          nameId={name.nameId}
          align="center"
          trigger={
            <LinkButton
              tone="quiet"
              track="Bid vote: show who voted"
              className={HUSHED_CLASS}
            >
              <S.lock aria-hidden="true" className="fr:size-icon-small" />
              {WORDS.showWhoVoted}
            </LinkButton>
          }
        />
      </div>
    ) : (
      // Each tab has its count.
      <BidVoteNames
        nameId={name.nameId}
        className="fr:mt-8 fr:w-member-card fr:max-w-full fr:overflow-hidden fr:rounded-group fr:border fr:border-line fr:bg-raised"
      />
    );
  }
  if (!name.count) return null;
  return (
    <>
      {name.hushed ? (
        <div className="fr:mt-5">
          <HushedToggle shown={asked} onChange={setAsked} />
        </div>
      ) : null}
      {/* Its line's room is kept, so showing it moves nothing on the page. */}
      <p className="fr:mx-0 fr:mt-2 fr:mb-0 fr:min-h-6 fr:text-body fr:tabular-nums">
        {asked || !name.hushed ? name.count.line : null}
      </p>
    </>
  );
}
