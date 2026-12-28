import { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { RushBidVoteNameView } from "@repo/hooks/rush-bid-vote";
import {
  RUSH_BID_VOTE_ANSWER_TRACK,
  RUSH_BID_VOTE_WORDS as WORDS,
} from "@repo/hooks/rush-bid-vote-words";
import { RUSH_BID_COLOUR } from "@repo/hooks/rush-people";
import type { RushBidVoteAnswer } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { opacity } from "@repo/theme/phone";
import { ProspectCard } from "@repo/ui/phone/prospect";
import { Take } from "@repo/ui/phone/take";
import { Menu, type MenuEntry, useMenu } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { TaskStack } from "@repo/ui/phone/task-card";

/** An answer's symbol, in the menu that changes it. */
const ANSWER_SYMBOLS: Record<RushBidVoteAnswer, SymbolName> = {
  yes: "thumbsUp",
  no: "thumbsDown",
  abstain: "minus",
};

/**
 * Everybody in a vote, a card each (#7674): the viewer's answer, changed from
 * its card, how many have voted to whoever runs it, and what came of each
 * once voting is over.
 */
export function BidVoteList({
  names,
  onAnswer,
  onNames,
}: {
  names: readonly RushBidVoteNameView[];
  onAnswer: (name: RushBidVoteNameView, answer: RushBidVoteAnswer) => void;
  /** Opens who gave each answer on a name. */
  onNames: (nameId: string) => void;
}) {
  if (names.length === 0) return <EmptyLine line={WORDS.noNames} />;
  return (
    <TaskStack>
      {names.map((name) => (
        <NameCard
          key={name.nameId}
          name={name}
          onAnswer={(answer) => onAnswer(name, answer)}
          onNames={() => onNames(name.nameId)}
        />
      ))}
    </TaskStack>
  );
}

function NameCard({
  name: { name, initials, line, split, pills, answer, opensNames },
  onAnswer,
  onNames,
}: {
  name: RushBidVoteNameView;
  onAnswer: (answer: RushBidVoteAnswer) => void;
  onNames: () => void;
}) {
  const card = useRef<View>(null);
  const menu = useMenu();
  const says = [line, split?.line].filter(Boolean).join(". ") || null;
  const drawn = (
    <ProspectCard
      initials={initials}
      color={RUSH_BID_COLOUR}
      name={name}
      line={says}
      end={
        pills ? (
          <Take quiet word={answer ?? WORDS.vote} />
        ) : opensNames ? (
          <Symbol name="people" tint={paper.inkLight} />
        ) : null
      }
    />
  );
  const label = [name, answer, says].filter(Boolean).join(", ");
  if (!pills && !opensNames) {
    return (
      <View accessible accessibilityLabel={label}>
        {drawn}
      </View>
    );
  }
  const answers: MenuEntry[] = (pills ?? []).map((pill) => ({
    label: pill.label,
    icon: ANSWER_SYMBOLS[pill.answer],
    checked: pill.picked,
    track: RUSH_BID_VOTE_ANSWER_TRACK,
    onSelect: () => onAnswer(pill.answer),
  }));
  return (
    <View ref={card} collapsable={false}>
      <Pressable
        {...pressTag(pills ? "Bid vote: change an answer" : WORDS.whoVoted)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={pills ? WORDS.yourVoteOn(name) : WORDS.whoVoted}
        onPress={(event) =>
          pills ? menu.openAt(event, card.current) : onNames()
        }
        style={({ pressed }) => (pressed || menu.at !== null) && styles.pressed}
      >
        {drawn}
      </Pressable>
      <Menu
        at={menu.at}
        entries={answers}
        onClose={menu.close}
        label={WORDS.yourVoteOn(name)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: opacity.pressed },
});
