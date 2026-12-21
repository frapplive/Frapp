import { StyleSheet, View } from "react-native";
import type { RushPayload } from "@repo/chat-core/cards";
import { cardFacts } from "@repo/chat-core/card-lines";
import {
  canReadCardRushCandidate,
  readLiveRushCandidate,
  RUSH_BID_WORDS,
  RUSH_CARD_TALLY_ERROR,
  rushCardBadgeLabel,
  rushCardControls,
  rushCardGateRefusal,
  rushCardName,
  rushCardTally,
  useBidRushCandidate,
  useCurrentChapter,
  useMyPermissions,
  useRushCandidate,
  useVoteRushCandidate,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";
import { space } from "../theme";
import { Button } from "../ui/button";
import { emojiText } from "../ui/emoji";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { useChapterModules, usePaidWriteHold } from "./chapter-modules";

/**
 * A rush candidate added in a conversation (`kind: "rush"`, #3383), today's
 * phone card in the new look (R6Cards). The message is a snapshot of one
 * `/rush add` (the candidate's name and who added them), or of an interest
 * form submission ("From interest form", #5985); the bid, the vote
 * count and the viewer's own vote are the live candidate, read back through
 * `useRushCandidate`, so the card follows the candidate without the row ever
 * changing. Voter names are never on the wire.
 *
 * The rules are today's cards' (`@repo/hooks`'s `rush-card.ts`): who may
 * read the candidate, the type line's badge, the tally and which controls to
 * offer. Nothing live until the candidate is read, Vote and Extend bid only
 * for a role that holds `rush:vote` / `rush:bid`, the count only for one
 * that holds `rush:view_results`, and no control while Recruitment is off
 * (`useChapterModules`). The type line is the chapter's own word for
 * recruitment (`vocab`). A write waits for a sent message, and says why
 * while the chapter's subscription or the connection won't take it
 * (`usePaidWriteHold`). A refusal is a toast: a gate's in a member's words
 * (`rushCardGateRefusal`), any other as the server words it.
 */
export function RushCard({
  payload,
  confirmed,
}: {
  payload: RushPayload;
  /** The message is on the server: a card still sending takes no taps. */
  confirmed: boolean;
}) {
  // The query, not a permission list: `undefined` ("not read yet") and
  // `[]` ("holds nothing") are read apart.
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const read = useRushCandidate(
    canReadCardRushCandidate(permissions) ? payload.candidate_id : undefined,
  );
  const live = readLiveRushCandidate(read.data);
  const chapter = useCurrentChapter();
  const word = vocab("recruitment", memberViewVocabulary(chapter.data));
  const modules = useChapterModules();
  const recruitmentOff =
    modules.status === "ready" && !modules.isEnabled("rush");
  const controls = rushCardControls({ live, recruitmentOff, permissions });
  const { hold, loading } = usePaidWriteHold();
  const vote = useVoteRushCandidate();
  const bid = useBidRushCandidate();
  const busy = !confirmed || loading || vote.isPending || bid.isPending;
  // No tally before the read, and none for a viewer who can't read it: the
  // snapshot's "0 votes" would be wrong for any candidate anyone voted for.
  const tally = live
    ? rushCardTally(live)
    : read.isError
      ? RUSH_CARD_TALLY_ERROR
      : null;
  const refused = (fallback: string) => (error: unknown) =>
    toast({
      line: rushCardGateRefusal(error) ?? errorCopy(error, fallback),
      track: "rush-card: rush card gate refusal",
    });

  return (
    <CardShell>
      <CardType>
        {live ? CHAT_CARD_WORDS.typed(word, rushCardBadgeLabel(live)) : word}
      </CardType>
      <CardTitle text={rushCardName(payload, live)} />
      <CardLine>
        {emojiText(
          cardFacts(
            payload.from_interest_form
              ? MORE_CARD_WORDS.fromInterestForm
              : MORE_CARD_WORDS.addedBy(payload.added_by_name),
            tally,
          ),
          "meta",
        )}
      </CardLine>
      {controls.length > 0 ? (
        <View style={styles.controls}>
          {controls.includes("vote") ? (
            <Button
              size="base"
              label={MORE_CARD_WORDS.vote}
              unmet={hold}
              pending={busy}
              onPress={() =>
                vote.mutate(payload.candidate_id, {
                  onError: refused(MORE_CARD_WORDS.voteFailed),
                })
              }
            />
          ) : null}
          {controls.includes("voted") ? (
            // What they did, not something to do: there is no unvote.
            <View style={styles.voted}>
              <Symbol name="check" size="small" />
              <CardLine>{MORE_CARD_WORDS.voted}</CardLine>
            </View>
          ) : null}
          {controls.includes("bid") ? (
            <Button
              size="base"
              label={RUSH_BID_WORDS.extend}
              unmet={hold}
              pending={busy}
              onPress={() =>
                bid.mutate(payload.candidate_id, {
                  onError: refused(MORE_CARD_WORDS.bidFailed),
                })
              }
            />
          ) : null}
        </View>
      ) : null}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  controls: {
    marginTop: space[2],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[3],
  },
  voted: { flexDirection: "row", alignItems: "center", gap: space[1] },
});
