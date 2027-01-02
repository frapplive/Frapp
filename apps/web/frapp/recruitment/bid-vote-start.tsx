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
import { bidVoteAddress } from "../shell/pages";
import { useWindowForm } from "../shell/use-window-form";
import { Button } from "@repo/ui/web/button";
import { DayAndTime } from "@repo/ui/web/day-and-time";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Face } from "@repo/ui/web/face";
import { PickerPill } from "@repo/ui/web/picker-pill";
import { useRouter } from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { Group } from "@repo/ui/web/group";
import { RadioGroup, RadioRow } from "@repo/ui/web/radio";
import { Row } from "@repo/ui/web/row";
import { LinkButton } from "@repo/ui/web/link-button";
import { Choice } from "@repo/ui/web/segments";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "@repo/ui/web/toast";
import { PressedTask } from "@repo/ui/web/task-card";

const tell = tellAs("bid-vote-start: line");

/**
 * Bid ready's link on the board (#7674): "Start a vote", for whoever runs
 * votes, with a popover that asks where it is held. While a vote runs it is the
 * task on top instead (`BidVoteBanner`).
 */
export function BidVoteLink({
  runs,
  running,
  fetched,
  candidates,
  stages,
  hold,
}: {
  /** `rushPipelineAccess(...).runVote`. */
  runs: boolean;
  /** `useRunningRushBidVote`'s vote; `undefined` until it is read. */
  running: RushBidVote | null | undefined;
  /** Its `isFetched`: the first read has come back, even as a failure. */
  fetched: boolean;
  candidates: readonly RushPipelineCandidate[];
  stages: readonly RushStage[];
  /** Why nothing can be changed in this chapter now, when it can't. */
  hold: string | null;
}) {
  const { isOffline } = useNetwork();
  const ready = bidReadyCandidates(candidates, stages);
  const link = bidVoteLink({
    runs,
    running,
    fetched,
    ready: ready.length,
    offline: isOffline,
  });
  return link && <StartLink link={link} ready={ready} hold={hold} />;
}

/**
 * The link and what it opens. It is drawn only while there is a link, so a vote
 * that starts takes an open popover with it, and the vote ending brings back
 * the link alone.
 */
function StartLink({
  link,
  ready,
  hold,
}: {
  link: NonNullable<ReturnType<typeof bidVoteLink>>;
  ready: readonly RushPipelineCandidate[];
  hold: string | null;
}) {
  const router = useRouter();
  const rail = useWindowForm() === "rail";
  const [starting, setStarting] = useState(false);
  const [entering, setEntering] = useState(false);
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
            label={link.label}
            track="Bid vote: start from the board"
            unmet={hold ?? link.why}
            disabled={link.disabled && link.why === null}
          />
        }
      >
        <StartVote
          tight={rail}
          ready={ready.length}
          hold={hold}
          onStarted={(voteId) => {
            setStarting(false);
            router.push(bidVoteAddress(voteId));
          }}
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
      />
    </>
  );
}

/** The task at the top of Recruitment while a vote runs, on every view. */
export function BidVoteBanner({ vote }: { vote: RushBidVote }) {
  const router = useRouter();
  const banner = bidVoteBanner(vote, useNowDate());
  const address = bidVoteAddress(banner.voteId);
  return (
    <PressedTask
      track="Bid vote: open from the top row"
      icon={"vote"}
      title={banner.title}
      line={banner.detail}
      take={{
        word: banner.take,
        label: `${banner.take}, ${banner.title}`,
        track: "Bid vote: vote from the top row",
        unmet: null,
        pending: false,
        onPress: () => router.push(address),
      }}
      href={address}
    />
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
  /** A phone's window: the closing time goes under its choice, never cut. */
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
  const closes = (
    <Popover
      label={WORDS.until}
      align={tight ? "center" : "end"}
      width="wide"
      onOpenChange={(open) => open && set({ mode: "until" })}
      trigger={
        <PickerPill
          shown={vote.untilLabel}
          placeholder={WORDS.date}
          label={WORDS.until}
        />
      }
    >
      <DayAndTime
        labels={WORDS}
        date={draft.date}
        time={draft.time}
        days={vote.days}
        onDate={(date) => set({ date })}
        onTime={(time) => set({ time })}
        problem={vote.timeProblem}
      />
    </Popover>
  );

  return (
    <>
      <div className="fr:px-1.5 fr:pt-1.5">
        <RadioGroup<RushBidVoteStartMode>
          plain
          label={WORDS.title}
          value={draft.mode}
          onChange={(mode) => set({ mode })}
        >
          <RadioRow
            value="room"
            size="compact"
            lead={<Symbol name="people" size="regular" />}
            title={WORDS.room}
          />
          <RadioRow
            value="until"
            size="compact"
            lead={<Symbol name="time" size="regular" />}
            title={WORDS.until}
            {...(tight ? { under: closes } : { control: closes })}
          />
        </RadioGroup>
      </div>
      <div className="fr:mx-3.5 fr:mt-1.5 fr:flex fr:items-center fr:justify-between fr:border-t fr:border-line fr:py-3">
        <div className="fr:pl-1.5">
          <LinkButton
            label={WORDS.enterResult}
            tone="quiet"
            onClick={onEnterResult}
          />
        </div>
        <Button
          label={WORDS.start}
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
        />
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
 * left as they are. Saved, each card on the board says how theirs went.
 */
function EnterResultDialog({
  open,
  onOpenChange,
  ready,
  hold,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ready: readonly RushPipelineCandidate[];
  hold: string | null;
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
            label={WORDS.save}
            variant="main"
            unmet={hold ?? results.why}
            pending={busy}
            onClick={() => {
              if (!results.send) return;
              void enterResults(results.send).then((saved) => {
                if (saved) close();
              });
            }}
          />
        </>
      }
    >
      <Group className="fr:max-h-search-list fr:overflow-y-auto">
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
