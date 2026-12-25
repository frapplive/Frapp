import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import type {
  RushBidVoteNamesTab,
  RushBidVoteNameView,
} from "@repo/hooks/rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "@repo/hooks/rush-bid-vote-words";
import { useRushBidVoteNames } from "@repo/hooks/use-rush-bid-vote";
import type { RushBidVoteAnswer } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { Face } from "../ui/face";
import { Row } from "../ui/row";
import { Tabs } from "../ui/segments";
import { Sheet, SheetList } from "../ui/sheet";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * Who gave each answer on a name the chapter has voted on (#7674), over the
 * vote's page and over a prospect's history: Yes, No and Abstained, each with
 * its count. Only somebody the vote shows its names to has a way in
 * (`opensNames`), and the API answers nobody else.
 */
export function BidVoteNamesSheet({
  of,
  onClose,
}: {
  /** Whose vote, or `null` while the sheet is closed. */
  of: Pick<RushBidVoteNameView, "nameId" | "name"> | null;
  onClose: () => void;
}) {
  return (
    <Sheet
      scrolls={false}
      open={of !== null}
      onClose={onClose}
      title={WORDS.whoVoted}
      meta={of?.name}
      height="tall"
      edge="flush"
    >
      <Names nameId={of?.nameId ?? null} />
    </Sheet>
  );
}

function Names({ nameId }: { nameId: string | null }) {
  const names = useRushBidVoteNames(nameId);
  const [answer, setAnswer] = useState<RushBidVoteAnswer>("yes");
  if (!names.tabs) {
    return names.failed ? (
      <ErrorCard title={WORDS.namesFailed} onRetry={names.tryAgain} />
    ) : (
      <Skeleton label={WORDS.whoVoted}>
        <SkeletonRow size="compact" />
        <SkeletonRow size="compact" width="short" />
        <SkeletonRow size="compact" />
      </Skeleton>
    );
  }
  return (
    <View style={styles.names}>
      <Tabs
        fills
        label={WORDS.whoVoted}
        tabs={names.tabs.map((tab) => ({
          value: tab.answer,
          label: tab.label,
          content: <People people={tab.people} />,
        }))}
        value={answer}
        onChange={setAnswer}
      />
    </View>
  );
}

function People({ people }: { people: RushBidVoteNamesTab["people"] }) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  if (people.length === 0) return <EmptyLine line={WORDS.nobody} />;
  return (
    <SheetList>
      {people.map(({ user_id: id, display_name: name }) => (
        <Row
          key={id}
          size="compact"
          lead={
            <Face
              size="medium"
              name={name}
              src={avatarFor(id)}
              tint={avatarTintFor(id)}
            />
          }
          title={name}
        />
      ))}
    </SheetList>
  );
}

const styles = StyleSheet.create({
  // Off the head's lines, as far as the list is off the tabs.
  names: { flex: 1, paddingTop: space[2] },
});
