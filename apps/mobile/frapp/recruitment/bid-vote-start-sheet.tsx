import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  useNowDate,
  useQueryOnline,
  type RushPipelineCandidate,
} from "@repo/hooks";
import type { RushBidVote } from "@repo/hooks/rush-bid-vote";
import {
  bidVoteResults,
  bidVoteStart,
  bidVoteStartDraft,
  withBidVoteResult,
  type BidVoteResultsDraft,
} from "@repo/hooks/rush-bid-vote-start";
import {
  RUSH_BID_VOTE_START_WORDS as WORDS,
  RUSH_BID_VOTE_WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { useRushBidVoteRunner } from "@repo/hooks/use-rush-bid-vote";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { Group, RadioGroup, RadioRow, Row } from "../ui/row";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { Symbol } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { WhenFields } from "../ui/when-menu";

const tell = tellAs("bid-vote-start-sheet: line");

const FIELD_WORDS = { day: WORDS.date, time: WORDS.time };

/**
 * Start a vote on everybody who is Bid ready (#7674), web's popover as a
 * sheet: in the room, or open until a day and time. Enter a result, for a
 * vote held outside Frapp, is a step in the same sheet.
 *
 * Mounted while it is open, so each opening starts afresh.
 */
export function BidVoteStartSheet({
  ready,
  onClose,
  onStarted,
}: {
  /** `bidReadyCandidates`, in the vote's order. */
  ready: readonly RushPipelineCandidate[];
  onClose: () => void;
  /** Opens the vote that came of it. */
  onStarted: (voteId: string) => void;
}) {
  const [entering, setEntering] = useState(false);
  const runner = useRushBidVoteRunner({ tell });
  const offline = !useQueryOnline();
  const open = (vote: RushBidVote | null) => {
    if (vote) onStarted(vote.id);
  };
  const step = { ready, offline, busy: runner.busy, onClose };
  return entering ? (
    <EnterResults
      {...step}
      onBack={() => setEntering(false)}
      onSave={(results) => void runner.enterResults(results).then(open)}
    />
  ) : (
    <StartVote
      {...step}
      onEnterResult={() => setEntering(true)}
      onStart={(what) => void runner.start(what).then(open)}
    />
  );
}

type StepProps = {
  ready: readonly RushPipelineCandidate[];
  offline: boolean;
  busy: boolean;
  onClose: () => void;
};

function StartVote({
  ready,
  offline,
  busy,
  onClose,
  onEnterResult,
  onStart,
}: StepProps & {
  onEnterResult: () => void;
  onStart: (what: NonNullable<ReturnType<typeof bidVoteStart>["send"]>) => void;
}) {
  const now = useNowDate();
  const [draft, setDraft] = useState(() => bidVoteStartDraft(new Date()));
  const start = bidVoteStart(draft, {
    now,
    ready: ready.length,
    offline,
    busy,
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.title}
      commit={{
        label: WORDS.start,
        unmet: start.why,
        pending: busy,
        onPress: () => {
          if (start.send) onStart(start.send);
        },
      }}
      options={<Button label={WORDS.enterResult} onPress={onEnterResult} />}
    >
      <View style={styles.form}>
        <RadioGroup
          label={WORDS.title}
          value={draft.mode}
          onChange={(mode) => setDraft({ ...draft, mode })}
        >
          <RadioRow
            value="room"
            size="base"
            lead={<Symbol name="people" tint={color.textMuted} />}
            title={WORDS.room}
          />
          <RadioRow
            value="until"
            size="base"
            lead={<Symbol name="time" tint={color.textMuted} />}
            title={WORDS.until}
          />
        </RadioGroup>
        {draft.mode === "until" ? (
          <WhenFields
            words={FIELD_WORDS}
            date={draft.date}
            time={draft.time}
            first={start.days.first}
            last={start.days.last}
            anchor={draft.time}
            problem={start.timeProblem}
            onDate={(date) => setDraft({ ...draft, date })}
            onTime={(time) => setDraft({ ...draft, time })}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const PICKS = [
  { value: "passed", label: RUSH_BID_VOTE_WORDS.passed },
  { value: "notPassed", label: RUSH_BID_VOTE_WORDS.notPassed },
] as const;

function EnterResults({
  ready,
  offline,
  busy,
  onClose,
  onBack,
  onSave,
}: StepProps & {
  onBack: () => void;
  onSave: (
    results: NonNullable<ReturnType<typeof bidVoteResults>["send"]>,
  ) => void;
}) {
  const [draft, setDraft] = useState<BidVoteResultsDraft>({});
  const results = bidVoteResults(draft, ready, { offline, busy });
  return (
    <Sheet
      open
      onClose={onClose}
      onStepBack={onBack}
      title={WORDS.enterResult}
      changed={Object.keys(draft).length > 0}
      commit={{
        label: WORDS.save,
        unmet: results.why,
        pending: busy,
        onPress: () => {
          if (results.send) onSave(results.send);
        },
      }}
    >
      <Group>
        {results.rows.map(({ candidate, passed }) => (
          <Row
            key={candidate.id}
            lead={<Face name={candidate.display_name} size="medium" />}
            title={candidate.display_name}
            wrap
            under={
              <Choice
                clearable
                options={PICKS}
                value={passed === null ? null : passed ? "passed" : "notPassed"}
                label={WORDS.resultOf(candidate.display_name)}
                track="Bid vote: enter a result"
                onChange={(pick) =>
                  setDraft((current) =>
                    withBidVoteResult(current, candidate.id, pick === "passed"),
                  )
                }
              />
            }
          />
        ))}
      </Group>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingBottom: space[2] },
});
