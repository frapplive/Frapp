import { Pressable, StyleSheet, Text, View } from "react-native";
import type {
  RushBidVoteAction,
  RushBidVoteNameView,
  RushBidVoteView,
} from "@repo/hooks/rush-bid-vote";
import {
  type RushBidVoteFact,
  useRushBidVoteAbout,
} from "@repo/hooks/rush-bid-vote-about";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { RUSH_BID_COLOUR } from "@repo/hooks/rush-people";
import { RUSH_PROSPECT_WORDS } from "@repo/hooks/rush-prospect";
import { moreLabel, type RushBidVoteAnswer } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import {
  color,
  opacity,
  size,
  space,
  text,
  useNarrowPhone,
} from "@repo/theme/phone";
import { Ballot, BallotSteps } from "@repo/ui/phone/ballot";
import { Note } from "@repo/ui/phone/note";
import { Button } from "@repo/ui/phone/button";
import { AtInset } from "@repo/ui/phone/edge";
import { Face } from "@repo/ui/phone/face";
import { useHeaderMarks } from "@repo/ui/phone/header-marks";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonWords } from "@repo/ui/phone/skeleton";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { useTopName } from "@repo/ui/phone/way-back";
import { AnswerPills } from "@repo/ui/phone/answer-pills";

/** Presses a runner's control: the screen asks first where the step says so. */
export type TakeBidVoteAction = (action: RushBidVoteAction) => void;

const FACT_SYMBOLS: Record<RushBidVoteFact["key"], SymbolName> = {
  met: "people",
  last: "phone",
};

/**
 * The page's top while one person is up: which of them this is, in its
 * middle, over a line for each. With several it opens everybody in the vote.
 */
export function BidVoteTop({
  view,
  more,
  onNames,
}: {
  view: RushBidVoteView;
  more: readonly MenuEntry[];
  onNames: () => void;
}) {
  const marks = useHeaderMarks();
  useTopName(view.title);
  const title = (
    <Text accessibilityRole="header" style={styles.title}>
      {view.title}
    </Text>
  );
  return (
    <View style={styles.top}>
      <View style={styles.row}>
        {/* As wide as the buttons across from it, so the name is centered. */}
        <View style={styles.side} />
        {view.steps ? (
          <Pressable
            {...pressTag("Bid vote: everybody")}
            accessibilityRole="button"
            accessibilityLabel={view.title}
            accessibilityHint={WORDS.everybody}
            onPress={onNames}
            style={({ pressed }) => [styles.door, pressed && styles.pressed]}
          >
            {title}
            <Symbol name="expand" size="small" tint={color.textMuted} />
          </Pressable>
        ) : (
          title
        )}
        <View style={[styles.side, styles.buttons]}>
          {marks}
          {more.length > 0 ? (
            <HeaderMenu label={moreLabel(WORDS.title)} entries={more} />
          ) : null}
        </View>
      </View>
      {view.steps ? <BallotSteps {...view.steps} /> : null}
    </View>
  );
}

/**
 * Somebody the chapter is voting on, on one card (#7674): what the viewer's
 * role reads of them on their own page, how many have voted in the room, and
 * what came of it.
 */
export function BidVoteStage({
  view,
  name,
  onNames,
}: {
  view: RushBidVoteView;
  name: RushBidVoteNameView;
  /** Opens who gave each answer. */
  onNames: () => void;
}) {
  const about = useRushBidVoteAbout({
    name,
    upNext: view.upNext,
    few: useNarrowPhone(),
  });
  const { notes, showAll } = about;
  return (
    <AtInset style={styles.stage}>
      <Ballot
        key={name.key}
        name={name.name}
        color={RUSH_BID_COLOUR}
        rating={name.rating}
        by={name.by}
        notes={
          about.loadingNotes ? (
            <Skeleton label={RUSH_PROSPECT_WORDS.loadingNotes}>
              <SkeletonWords size="body" width="long" />
              <SkeletonWords size="body" />
            </Skeleton>
          ) : notes.length > 0 ? (
            <>
              {notes.map((note) => (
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
                <Button
                  size="small"
                  track="Bid vote: all notes"
                  label={showAll.label}
                  onPress={showAll.show}
                />
              ) : null}
            </>
          ) : null
        }
        facts={about.facts.map(({ key, words }) => ({
          key,
          words,
          symbol: <Symbol name={FACT_SYMBOLS[key]} tint={paper.inkLight} />,
        }))}
        turnout={name.turnout}
        outcome={name.outcome}
        split={name.split}
        foot={
          name.opensNames ? (
            <Button size="small" label={WORDS.whoVoted} onPress={onNames} />
          ) : null
        }
      />
      {about.failed ? (
        <ErrorCard title={about.failed} onRetry={about.tryAgain} />
      ) : null}
    </AtInset>
  );
}

/** What the person on the stage is answered with, or moved on by, at a thumb. */
export function BidVoteFoot({
  view,
  name,
  onAnswer,
  onAction,
}: {
  view: RushBidVoteView;
  name: RushBidVoteNameView;
  onAnswer: (answer: RushBidVoteAnswer) => void;
  onAction: TakeBidVoteAction;
}) {
  const actions = isVoting(name) ? [] : view.actions;
  if (!name.pills && actions.length === 0 && !view.rules) return null;
  return (
    <AtInset style={styles.foot}>
      {name.pills ? (
        <AnswerPills
          size="stage"
          label={WORDS.yourVoteOn(name.name)}
          track={RUSH_BID_VOTE_ANSWER_TRACK}
          options={name.pills}
          onPick={onAnswer}
        />
      ) : null}
      {actions.length > 0 ? (
        <View style={styles.actions}>
          {actions.map((action, at) => (
            <View key={action.key} style={styles.action}>
              <Button
                wide
                size="stage"
                // Voting again is never what the page is for.
                variant={
                  at === 0 && action.key !== "again" ? "accent" : "quiet"
                }
                label={action.label}
                track={`Bid vote: ${action.key}`}
                unmet={action.why}
                pending={action.disabled && action.why === null}
                onPress={() => onAction(action)}
              />
            </View>
          ))}
        </View>
      ) : null}
      {view.rules ? <Text style={styles.rules}>{view.rules}</Text> : null}
    </AtInset>
  );
}

const isVoting = (name: RushBidVoteNameView) => name.phase === "voting";

/**
 * A runner's actions the bar holds: a list's main one, and what is done to
 * somebody still being voted on, under the answers. Once that is over they
 * have the answers' place (`BidVoteFoot`).
 */
export function bidVoteBarActions(
  view: RushBidVoteView,
): readonly RushBidVoteAction[] {
  if (view.layout === "list") return view.actions.slice(0, 1);
  return view.stage && isVoting(view.stage) ? view.actions : [];
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: size.screenInset, paddingTop: space[1] },
  row: { flexDirection: "row", alignItems: "center", minHeight: size.touch },
  side: { flexGrow: 1, flexBasis: 0, minWidth: size.touch },
  // A bare symbol's own edge is the screen's, not its touch area's.
  buttons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginRight: -space[2.5],
  },
  door: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minHeight: size.touch,
    gap: space[1],
  },
  pressed: { opacity: opacity.pressed },
  title: {
    ...text("title", "semibold"),
    color: color.text,
    flexShrink: 1,
    textAlign: "center",
  },
  stage: { gap: space[4], paddingTop: space[1] },
  foot: { gap: space[3], paddingTop: space[3] },
  // The main one at the right, by the thumb, and on top where they don't fit.
  actions: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: space[2.5],
  },
  action: { flexGrow: 1 },
  rules: {
    ...text("label"),
    color: color.textMuted,
    textAlign: "center",
    alignSelf: "center",
    maxWidth: size.memberCard,
    paddingHorizontal: space[6],
  },
});
