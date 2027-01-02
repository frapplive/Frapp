import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { RUSH_BID_VOTE_WORDS } from "@repo/hooks/rush-bid-vote-words";
import type {
  RushBidEvent,
  RushHistoryItem,
  RushHistoryMark,
} from "@repo/hooks/rush-prospect";
import { useRushNewest } from "@repo/hooks/rush-prospect-pane";
import { color, opacity, space } from "@repo/theme/phone";
import { History } from "@repo/ui/phone/history";
import { pressTag } from "@repo/ui/phone/press-name";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { bidVotePath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { BidVoteNamesSheet } from "./bid-vote-names-sheet";
import { KIND_SYMBOLS } from "./log-contact-sheet";

const BID_SYMBOLS: Record<RushBidEvent, SymbolName> = {
  given: "recruitment",
  joined: "done",
  saidNo: "close",
  invited: "invite",
  voted: "thumbsUp",
  votedAgainst: "thumbsDown",
};

const symbolOf = (mark: RushHistoryMark): SymbolName => {
  switch (mark.kind) {
    case "signedUp":
      return "checkIn";
    case "added":
      return "invite";
    case "contact":
      return KIND_SYMBOLS[mark.contact];
    default:
      return BID_SYMBOLS[mark.event];
  }
};

/**
 * What has happened with them, the newest first. A vote's count has a lock
 * unless every member may read it, and where its names may be read too, the
 * line has people at its end and opens who gave each answer, with the way to
 * the vote for whoever may open it.
 */
export function ProspectHistory({
  items,
  name,
}: {
  items: readonly RushHistoryItem[];
  /** Whose votes they were, for the names' sheet. */
  name: string;
}) {
  const nav = useShellNav();
  const [voted, setVoted] = useState<string | null>(null);
  const shown = useRushNewest(items, "first");
  return (
    <>
      <History
        items={shown.items.map(({ id, mark, title, line, vote }) => ({
          id,
          symbol: <Symbol name={symbolOf(mark)} tint={color.textMuted} />,
          title,
          line,
          end:
            vote && (vote.locked || vote.opensNames) ? (
              <View style={styles.marks}>
                {vote.locked ? (
                  <Symbol name="lock" size="small" tint={color.textMuted} />
                ) : null}
                {vote.opensNames ? (
                  <Symbol name="people" size="small" tint={color.textMuted} />
                ) : null}
              </View>
            ) : null,
          around: vote?.opensNames
            ? (drawn) => (
                <Pressable
                  {...pressTag("Prospect: who voted")}
                  accessibilityRole="button"
                  accessibilityHint={RUSH_BID_VOTE_WORDS.showWhoVoted}
                  onPress={() => setVoted(vote.nameId)}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  {drawn}
                </Pressable>
              )
            : undefined,
        }))}
      />
      {shown.showAll ? (
        <LinkButton
          track="Prospect: all history"
          label={shown.showAll.label}
          onPress={shown.showAll.show}
        />
      ) : null}
      <BidVoteNamesSheet
        of={voted ? { nameId: voted, name } : null}
        onClose={() => setVoted(null)}
        onOpenVote={(voteId) => {
          setVoted(null);
          nav(bidVotePath(voteId));
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  marks: { flexDirection: "row", gap: space[1.5] },
  pressed: { opacity: opacity.pressed },
});
