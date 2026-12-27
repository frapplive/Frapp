import { StyleSheet, Text, View } from "react-native";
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
import { Rating } from "@repo/ui/phone/rating";
import { color, size, space, text } from "@repo/theme/phone";
import { AnswerPills } from "../ui/answer-pills";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import {
  BidVoteChips,
  BidVoteCountLine,
  OutcomeSymbol,
} from "./bid-vote-stage";

/**
 * A vote with several names, answered down the list (#7674): each name with
 * its rating and the viewer's three answers, how many have voted to whoever
 * runs it, and what came of it once voting is over.
 */
export function BidVoteList({
  view,
  onAnswer,
  onNames,
}: {
  view: RushBidVoteView;
  onAnswer: (name: RushBidVoteNameView, answer: RushBidVoteAnswer) => void;
  /** Opens who gave each answer on a name. */
  onNames: (nameId: string) => void;
}) {
  if (view.names.length === 0) return <EmptyLine line={WORDS.noNames} />;
  // A result entered from a vote held somewhere else has none.
  const chips = [view.chips.seenBy, view.chips.pass, view.chips.until];
  return (
    <View style={styles.list}>
      {chips.some((chip) => chip !== null) ? (
        <View style={styles.chips}>
          <BidVoteChips chips={chips} />
        </View>
      ) : null}
      <Group>
        {view.names.map((name) => (
          <Row
            key={name.nameId}
            lead={<Face name={name.name} size="medium" />}
            title={name.name}
            wrap
            meta={(voting(name) && name.line) || undefined}
            trailing={
              name.rating ? (
                <Rating
                  on="row"
                  average={name.rating.average}
                  label={RUSH_BOARD_WORDS.rating(name.rating.average)}
                />
              ) : undefined
            }
            under={
              name.pills ? (
                <AnswerPills
                  key={name.key}
                  label={WORDS.yourVoteOn(name.name)}
                  track={RUSH_BID_VOTE_ANSWER_TRACK}
                  options={name.pills}
                  onPick={(answer) => onAnswer(name, answer)}
                />
              ) : voting(name) ? undefined : (
                <Result name={name} onNames={() => onNames(name.nameId)} />
              )
            }
          />
        ))}
      </Group>
    </View>
  );
}

const voting = (name: RushBidVoteNameView) => name.phase === "voting";

/**
 * What came of a name: its word and count on one line, or two where they
 * don't fit, and the way to who voted always on a line of its own.
 */
function Result({
  name,
  onNames,
}: {
  name: RushBidVoteNameView;
  onNames: () => void;
}) {
  return (
    <View style={styles.result}>
      <View style={styles.came}>
        {name.line ? (
          <View style={styles.line}>
            <OutcomeSymbol phase={name.phase} size="small" />
            <Text style={styles.word}>{name.line}</Text>
          </View>
        ) : null}
        {name.phase === "short" && name.turnout ? (
          <Text style={styles.turnout}>{name.turnout.line}</Text>
        ) : (
          <BidVoteCountLine name={name} inRow />
        )}
      </View>
      {name.opensNames ? (
        <LinkButton label={WORDS.whoVoted} onPress={onNames} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[4] },
  chips: { paddingHorizontal: size.screenInset },
  result: { alignItems: "flex-start", gap: space[2] },
  came: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space[3],
    rowGap: space[1],
  },
  line: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  word: { ...text("label"), color: color.text },
  turnout: { ...text("label"), color: color.textMuted },
});
