import { type Dispatch, type SetStateAction, useState } from "react";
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
  type BidVoteStartDraft,
} from "@repo/hooks/rush-bid-vote-start";
import {
  RUSH_BID_VOTE_START_WORDS as WORDS,
  RUSH_BID_VOTE_WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { useRushBidVoteRunner } from "@repo/hooks/use-rush-bid-vote";
import { color, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { RadioGroup, RadioRow } from "@repo/ui/phone/radio";
import { Row } from "@repo/ui/phone/row";
import { Choice } from "@repo/ui/phone/segments";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { WhenFields } from "../ui/when-menu";

const tell = tellAs("bid-vote-start-sheet: line");

const FIELD_WORDS = { day: WORDS.date, time: WORDS.time };

/**
 * Start a vote on everybody who is Bid ready (#7674), web's popover as a
 * sheet: in the room, or open until a day and time. Enter a result, for a
 * vote held outside Frapp, is a step in the same sheet. Going between the
 * two keeps what was picked on each, and closing on either asks before
 * picked results are lost.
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
  const [start, setStart] = useState(() => bidVoteStartDraft(new Date()));
  const [results, setResults] = useState<BidVoteResultsDraft>({});
  const runner = useRushBidVoteRunner({ tell });
  const offline = !useQueryOnline();
  const open = (vote: RushBidVote | null) => {
    if (vote) onStarted(vote.id);
  };
  const step = {
    ready,
    offline,
    busy: runner.busy,
    changed: Object.keys(results).length > 0,
    onClose,
  };
  return entering ? (
    <EnterResults
      {...step}
      draft={results}
      onDraft={setResults}
      onBack={() => setEntering(false)}
      onSave={(what) => void runner.enterResults(what).then(open)}
    />
  ) : (
    <StartVote
      {...step}
      draft={start}
      onDraft={setStart}
      onEnterResult={() => setEntering(true)}
      onStart={(what) => void runner.start(what).then(open)}
    />
  );
}

type StepProps = {
  ready: readonly RushPipelineCandidate[];
  offline: boolean;
  busy: boolean;
  /** Results are picked, and closing would lose them. */
  changed: boolean;
  onClose: () => void;
};

function StartVote({
  ready,
  offline,
  busy,
  changed,
  onClose,
  draft,
  onDraft,
  onEnterResult,
  onStart,
}: StepProps & {
  draft: BidVoteStartDraft;
  onDraft: (draft: BidVoteStartDraft) => void;
  onEnterResult: () => void;
  onStart: (what: NonNullable<ReturnType<typeof bidVoteStart>["send"]>) => void;
}) {
  const now = useNowDate();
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
      changed={changed}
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
          onChange={(mode) => onDraft({ ...draft, mode })}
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
            onDate={(date) => onDraft({ ...draft, date })}
            onTime={(time) => onDraft({ ...draft, time })}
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
  changed,
  onClose,
  draft,
  onDraft,
  onBack,
  onSave,
}: StepProps & {
  draft: BidVoteResultsDraft;
  onDraft: Dispatch<SetStateAction<BidVoteResultsDraft>>;
  onBack: () => void;
  onSave: (
    results: NonNullable<ReturnType<typeof bidVoteResults>["send"]>,
  ) => void;
}) {
  const results = bidVoteResults(draft, ready, { offline, busy });
  return (
    <Sheet
      open
      onClose={onClose}
      onStepBack={onBack}
      title={WORDS.enterResult}
      changed={changed}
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
                size="small"
                clearable
                options={PICKS}
                value={passed === null ? null : passed ? "passed" : "notPassed"}
                label={WORDS.resultOf(candidate.display_name)}
                track="Bid vote: enter a result"
                onChange={(pick) =>
                  onDraft((current) =>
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
