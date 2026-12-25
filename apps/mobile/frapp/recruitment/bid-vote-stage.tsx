import { StyleSheet, Text, View } from "react-native";
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import type {
  RushBidVoteAction,
  RushBidVoteNameView,
  RushBidVotePhase,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import type { RushBidVoteAnswer } from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { AnswerPills } from "../ui/answer-pills";
import { Button } from "../ui/button";
import { Chip } from "../ui/chip";
import { Face } from "../ui/face";
import { ProgressBar } from "../ui/progress";
import { useAccent } from "../ui/provider";
import { LinkButton } from "../ui/section-header";
import { Stars } from "../ui/stars";
import { Symbol, type SymbolName } from "../ui/symbol";

/** Presses a runner's control: the screen asks first where the step says so. */
export type TakeBidVoteAction = (action: RushBidVoteAction) => void;

const OUTCOME: Partial<
  Record<RushBidVotePhase, { symbol: SymbolName; tint: string }>
> = {
  counting: { symbol: "waiting", tint: color.textMuted },
  short: { symbol: "waiting", tint: color.warn },
  passed: { symbol: "done", tint: color.ok },
  notPassed: { symbol: "unavailable", tint: color.textMuted },
};

/** The outcome's picture, beside its word on the stage and in the list. */
export function OutcomeSymbol({
  phase,
  size: step,
}: {
  phase: RushBidVotePhase;
  size?: "small" | "regular" | "large";
}) {
  const outcome = OUTCOME[phase];
  return outcome ? (
    <Symbol name={outcome.symbol} size={step} tint={outcome.tint} />
  ) : null;
}

/** The vote's rules as chips. */
export function BidVoteChips({
  chips,
  centred = false,
}: {
  chips: readonly RushBidVoteView["chips"]["pass"][];
  centred?: boolean;
}) {
  return (
    <View style={[styles.chips, centred && styles.chipsCentred]}>
      {chips.map((chip) =>
        chip ? (
          <Chip
            key={chip.label}
            label={chip.label}
            lead={
              chip.symbol ? (
                <Symbol
                  name={chip.symbol === "clock" ? "time" : chip.symbol}
                  size="small"
                />
              ) : undefined
            }
          />
        ) : null,
      )}
    </View>
  );
}

/** "39 yes, 4 no, 1 abstained", with a lock where only a runner reads it. */
export function BidVoteCountLine({
  name,
  inRow = false,
}: {
  name: RushBidVoteNameView;
  /** Beside the outcome in a list, in that line's size. */
  inRow?: boolean;
}) {
  if (!name.count) return null;
  return (
    <View style={styles.count}>
      <Text style={inRow ? styles.metaLine : styles.muted}>
        {name.count.line}
      </Text>
      {name.hushed ? (
        <Symbol name="lock" size="small" tint={color.textMuted} />
      ) : null}
    </View>
  );
}

/**
 * One name, the whole height of the phone (#7674): the face, the name, what
 * they are known by and their rating. While it is voted on, the viewer's
 * answers, the rules, and how many have voted against the quorum; once it is
 * over, what came of it and what a runner may do next.
 */
export function BidVoteStage({
  view,
  name,
  onAnswer,
  onAction,
  onNames,
}: {
  view: RushBidVoteView;
  name: RushBidVoteNameView;
  onAnswer: (answer: RushBidVoteAnswer) => void;
  onAction: TakeBidVoteAction;
  /** Opens who gave each answer. */
  onNames: () => void;
}) {
  const accent = useAccent();
  const { turnout, rating } = name;
  const voting = name.phase === "voting";
  return (
    <View style={styles.stage}>
      <Face name={name.name} size="stage" />
      <Text accessibilityRole="header" style={styles.name}>
        {name.name}
      </Text>
      {name.meta.length > 0 ? (
        <View style={styles.meta}>
          {name.meta.map((line) => (
            <Text key={line} style={styles.metaLine} numberOfLines={1}>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
      {rating ? (
        <View style={styles.rating}>
          <Stars {...rating} label={RUSH_BOARD_WORDS.rating(rating.average)} />
        </View>
      ) : null}

      {name.pills ? (
        <View style={styles.answers}>
          <AnswerPills
            size="stage"
            label={WORDS.yourVoteOn(name.name)}
            track={RUSH_BID_VOTE_ANSWER_TRACK}
            options={name.pills}
            onPick={onAnswer}
          />
        </View>
      ) : null}
      {voting ? (
        <View style={name.pills ? styles.rules : styles.answers}>
          <BidVoteChips
            centred
            chips={[view.chips.seenBy, view.chips.pass, view.chips.until]}
          />
        </View>
      ) : null}

      {name.outcome ? (
        <View style={styles.outcome} accessibilityLiveRegion="polite">
          <OutcomeSymbol phase={name.phase} size="large" />
          <Text style={styles.outcomeWord}>{name.outcome}</Text>
        </View>
      ) : null}
      {name.count ? (
        <View style={styles.under}>
          <BidVoteCountLine name={name} />
        </View>
      ) : null}
      {name.opensNames ? (
        <View style={styles.under}>
          <LinkButton label={WORDS.whoVoted} onPress={onNames} />
        </View>
      ) : null}

      {turnout ? (
        <View style={voting ? styles.turnout : styles.turnoutShort}>
          <ProgressBar
            size="thick"
            share={turnout.fill}
            fill={turnout.tone === "warn" ? color.warn : accent.primary}
            mark={{ share: turnout.mark, label: turnout.quorum }}
          />
          <Text style={[styles.muted, styles.turnoutLine]}>{turnout.line}</Text>
        </View>
      ) : null}

      <StageActions view={view} onAction={onAction} />
    </View>
  );
}

/**
 * What a runner may do once a name is over, under what came of it. The rest
 * of what they do is the screen's commit, in its action bar.
 */
function StageActions({
  view,
  onAction,
}: {
  view: RushBidVoteView;
  onAction: TakeBidVoteAction;
}) {
  if (bidVoteBarActions(view).length > 0 || view.actions.length === 0) {
    return null;
  }
  const [first, ...rest] = view.actions;
  return (
    <View style={styles.actions}>
      <Button
        // Voting again is never what the page is for.
        variant={first!.key === "again" ? "quiet" : "main"}
        label={first!.label}
        track={`Bid vote: ${first!.key}`}
        unmet={first!.why}
        pending={first!.disabled && first!.why === null}
        onPress={() => onAction(first!)}
      />
      {rest.map((action) => (
        <LinkButton
          key={action.key}
          label={action.label}
          track={`Bid vote: ${action.key}`}
          disabled={action.disabled && action.why === null}
          unmet={action.why}
          onPress={() => onAction(action)}
        />
      ))}
    </View>
  );
}

/**
 * A runner's actions that are the screen's commit, for its action bar: what is
 * done to a name still being voted on or still to come, and to a day vote that
 * needs another day.
 */
export function bidVoteBarActions(
  view: RushBidVoteView,
): readonly RushBidVoteAction[] {
  if (view.layout === "list") return view.actions.slice(0, 1);
  return view.actions.some((action) => ["close", "open"].includes(action.key))
    ? view.actions
    : [];
}

const styles = StyleSheet.create({
  stage: {
    alignItems: "center",
    paddingTop: space[14],
    paddingHorizontal: size.screenInset,
  },
  name: {
    ...text("displayLarge"),
    color: color.text,
    textAlign: "center",
    marginTop: space[4.5],
  },
  meta: { alignItems: "center", marginTop: space[1.5] },
  metaLine: { ...text("label"), color: color.textMuted },
  muted: { ...text("body"), color: color.textMuted },
  rating: { marginTop: space[2] },
  answers: { marginTop: space[12] },
  rules: { marginTop: space[6] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  chipsCentred: { justifyContent: "center" },
  outcome: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    marginTop: space[12],
  },
  outcomeWord: { ...text("heading"), color: color.text },
  under: { marginTop: space[1.5] },
  count: { flexDirection: "row", alignItems: "center", gap: space[2] },
  turnout: { width: size.menu, marginTop: space[10] },
  turnoutShort: { width: size.menu, marginTop: space[4] },
  turnoutLine: { textAlign: "center", marginTop: space[1] },
  actions: { alignItems: "center", gap: space[4], marginTop: space[8] },
});
