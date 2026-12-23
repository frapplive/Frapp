"use client";

import { useState } from "react";
import {
  bidReadyCandidates,
  bidVoteResults,
  bidVoteStart,
  bidVoteStartDraft,
  withBidVoteResult,
  type BidVoteResultsDraft,
} from "@repo/hooks/rush-bid-vote-start";
import {
  bidVoteBanner,
  bidVoteLink,
  type RushBidVote,
} from "@repo/hooks/rush-bid-vote";
import {
  RUSH_BID_VOTE_START_WORDS as WORDS,
  RUSH_BID_VOTE_WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import type { RushPipelineCandidate, RushStage } from "@repo/hooks";
import { useNowDate } from "@repo/hooks/use-now";
import { useRushBidVoteRunner } from "@repo/hooks/use-rush-bid-vote";
import type { RushBidVoteStartMode } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { useWindowForm } from "../shell/use-window-form";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Face } from "../ui/face";
import { Field } from "../ui/field";
import { PickerPill } from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { S } from "../ui/symbol";
import { TimeField } from "../ui/time-field";
import { tellAs } from "../ui/toast";

const tell = tellAs("bid-vote-start: line");

/**
 * Bid ready's link on the board (#7674): "Start a vote", for whoever runs
 * votes, with a popover that asks where it is held; while a vote runs, "Bid
 * vote", which opens it, for its voters too.
 */
export function BidVoteLink({
  runs,
  running,
  candidates,
  stages,
  hold,
  onOpen,
}: {
  /** `rushPipelineAccess(...).runVote`. */
  runs: boolean;
  /** `useRunningRushBidVote`'s vote; `undefined` until it is read. */
  running: RushBidVote | null | undefined;
  candidates: readonly RushPipelineCandidate[];
  stages: readonly RushStage[];
  /** Why nothing can be changed in this chapter now, when it can't. */
  hold: string | null;
  onOpen: (voteId: string) => void;
}) {
  const { isOffline } = useNetwork();
  const rail = useWindowForm() === "rail";
  const [starting, setStarting] = useState(false);
  const [entering, setEntering] = useState(false);
  const ready = bidReadyCandidates(candidates, stages);
  const link = bidVoteLink({
    runs,
    running,
    ready: ready.length,
    offline: isOffline,
  });
  if (!link) return null;
  if (link.opens === "vote") {
    return (
      <LinkButton
        track="Bid vote: open from the board"
        onClick={() => onOpen(link.voteId)}
      >
        {link.label}
      </LinkButton>
    );
  }
  return (
    <>
      <Popover
        open={starting}
        onOpenChange={setStarting}
        align="center"
        label={WORDS.title}
        padded={false}
        width="content"
        className={rail ? "fr:w-float-room-across" : "fr:min-w-member-card"}
        trigger={
          <LinkButton
            track="Bid vote: start from the board"
            unmet={hold ?? link.why}
            disabled={link.disabled && link.why === null}
          >
            {link.label}
          </LinkButton>
        }
      >
        <StartVote
          tight={rail}
          ready={ready.length}
          hold={hold}
          onStarted={onOpen}
          onEnterResult={() => {
            setStarting(false);
            setEntering(true);
          }}
        />
      </Popover>
      <EnterResultDialog
        open={entering}
        onOpenChange={setEntering}
        ready={ready}
        hold={hold}
        onSaved={onOpen}
      />
    </>
  );
}

/** The row at the top of Recruitment while a vote runs, on every view. */
export function BidVoteBanner({
  vote,
  onOpen,
}: {
  vote: RushBidVote;
  onOpen: (voteId: string) => void;
}) {
  const banner = bidVoteBanner(vote, useNowDate());
  return (
    <Group>
      <Row
        lead={<S.vote aria-hidden="true" className="fr:size-icon" />}
        title={banner.title}
        meta={banner.detail}
        track="Bid vote: open from the top row"
        trailing={
          <S.open
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        }
        onOpen={() => onOpen(banner.voteId)}
      />
    </Group>
  );
}

/** The popover: in the room, or open until a time; and Start. */
function StartVote({
  tight,
  ready,
  hold,
  onStarted,
  onEnterResult,
}: {
  /** A phone's window: the closing time takes the room of the insets. */
  tight: boolean;
  ready: number;
  hold: string | null;
  onStarted: (voteId: string) => void;
  onEnterResult: () => void;
}) {
  const now = useNowDate();
  const { isOffline } = useNetwork();
  const [draft, setDraft] = useState(() => bidVoteStartDraft(new Date()));
  const { start, busy } = useRushBidVoteRunner({ tell });
  const vote = bidVoteStart(draft, { now, ready, offline: isOffline, busy });
  const set = (change: Partial<typeof draft>) =>
    setDraft((current) => ({ ...current, ...change }));
  const why = hold ?? vote.why;

  return (
    <>
      <RadioGroup<RushBidVoteStartMode>
        plain
        label={WORDS.title}
        value={draft.mode}
        onChange={(mode) => set({ mode })}
        className={cn("fr:pt-1.5", !tight && "fr:px-1.5")}
      >
        <RadioRow
          value="room"
          size="compact"
          lead={<S.people aria-hidden="true" className="fr:size-icon" />}
          title={WORDS.room}
        />
        <RadioRow
          value="until"
          size="compact"
          lead={<S.time aria-hidden="true" className="fr:size-icon" />}
          title={WORDS.until}
          control={
            <Popover
              label={WORDS.until}
              align="end"
              onOpenChange={(open) => open && set({ mode: "until" })}
              trigger={
                <PickerPill
                  shown={vote.untilLabel}
                  placeholder={WORDS.date}
                  label={WORDS.until}
                />
              }
            >
              <div className="fr:flex fr:gap-3">
                <Field label={WORDS.date} className="fr:flex-1">
                  <DateField
                    value={draft.date || null}
                    onChange={(date) => set({ date })}
                    min={vote.days.first}
                    max={vote.days.last}
                  />
                </Field>
                <Field
                  label={WORDS.time}
                  className="fr:flex-1"
                  error={draft.date && draft.time ? vote.timeProblem : null}
                >
                  <TimeField
                    value={draft.time || null}
                    onChange={(time) => set({ time })}
                  />
                </Field>
              </div>
            </Popover>
          }
        />
      </RadioGroup>
      <div className="fr:mx-3.5 fr:mt-1.5 fr:flex fr:items-center fr:justify-between fr:border-t fr:border-line fr:py-3">
        <LinkButton
          tone="quiet"
          className={tight ? undefined : "fr:pl-1.5"}
          onClick={onEnterResult}
        >
          {WORDS.enterResult}
        </LinkButton>
        <Button
          variant="main"
          size="small"
          unmet={why}
          pending={busy}
          onClick={() => {
            if (!vote.send) return;
            void start(vote.send).then((started) => {
              if (started) onStarted(started.id);
            });
          }}
        >
          {WORDS.start}
        </Button>
      </div>
    </>
  );
}

const RESULTS = [
  { value: "passed", label: RUSH_BID_VOTE_WORDS.passed },
  { value: "notPassed", label: RUSH_BID_VOTE_WORDS.notPassed },
] as const;

/**
 * What a vote held outside Frapp decided (#7674): everyone who is Bid ready,
 * each Passed or Not passed, none picked. Somebody the vote didn't reach is
 * left as they are. Saved, it opens as any vote that is over does.
 */
function EnterResultDialog({
  open,
  onOpenChange,
  ready,
  hold,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ready: readonly RushPipelineCandidate[];
  hold: string | null;
  onSaved: (voteId: string) => void;
}) {
  const { isOffline } = useNetwork();
  const [draft, setDraft] = useState<BidVoteResultsDraft>({});
  const { enterResults, busy } = useRushBidVoteRunner({ tell });
  const results = bidVoteResults(draft, ready, { offline: isOffline, busy });
  const close = () => {
    setDraft({});
    onOpenChange(false);
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={WORDS.enterResult}
      size="wide"
      changed={Object.keys(draft).length > 0}
      busy={busy}
      actions={
        <>
          <DialogCancel />
          <Button
            variant="main"
            unmet={hold ?? results.why}
            pending={busy}
            onClick={() => {
              if (!results.send) return;
              void enterResults(results.send).then((saved) => {
                if (!saved) return;
                close();
                onSaved(saved.id);
              });
            }}
          >
            {WORDS.save}
          </Button>
        </>
      }
    >
      <Group className="fr:max-h-picker-list fr:overflow-y-auto">
        {results.rows.map(({ candidate, passed }) => (
          <Row
            key={candidate.id}
            lead={<Face size="medium" name={candidate.display_name} />}
            title={candidate.display_name}
            wrap
            trailingFolds
            trailing={
              <Choice
                clearable
                label={WORDS.resultOf(candidate.display_name)}
                track="Bid vote: enter a result"
                value={passed === null ? null : passed ? "passed" : "notPassed"}
                options={RESULTS}
                onChange={(picked) =>
                  setDraft((current) =>
                    withBidVoteResult(
                      current,
                      candidate.id,
                      picked === "passed",
                    ),
                  )
                }
              />
            }
          />
        ))}
      </Group>
    </Dialog>
  );
}
