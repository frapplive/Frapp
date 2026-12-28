import { View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import type {
  RushBidVoteNamesTab,
  RushBidVoteNameView,
} from "@repo/hooks/rush-bid-vote";
import { RUSH_BID_VOTE_WORDS as WORDS } from "@repo/hooks/rush-bid-vote-words";
import { useRushBidVoteNames } from "@repo/hooks/use-rush-bid-vote";
import { Face } from "@repo/ui/phone/face";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Sheet } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";

/**
 * Who gave each answer on a name the chapter has voted on (#7674), over the
 * vote's page and over a prospect's history: Yes, No and Abstained, one under
 * the other, each with its count. Only somebody the vote shows its names to has a way in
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
    <>
      {names.tabs.map((tab) => (
        <View key={tab.answer}>
          <SectionHeader title={tab.label} />
          {tab.people.length > 0 ? (
            <People people={tab.people} />
          ) : (
            <EmptyLine line={WORDS.nobody} />
          )}
        </View>
      ))}
    </>
  );
}

function People({ people }: { people: RushBidVoteNamesTab["people"] }) {
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  return people.map(({ user_id: id, display_name: name }) => (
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
  ));
}
