"use client";

import type { RushPayload } from "@repo/chat-core/integrations/payloads";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  canReadCardRushCandidate,
  readLiveRushCandidate,
  RUSH_CARD_TALLY_ERROR,
  rushCardBadgeLabel,
  rushCardControls,
  rushCardGateRefusal,
  rushCardTally,
  RUSH_BID_WORDS,
  useBidRushCandidate,
  useCurrentChapter,
  useMyPermissions,
  useRushCandidate,
  useVoteRushCandidate,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { EmojiText } from "../ui/emoji";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { useChapterModules, usePaidWriteHold } from "./chapter-modules";

/**
 * A recruitment candidate posted in a conversation (#7590): the chapter's
 * word for recruitment with where the bid stands, the candidate's name, who
 * added them (or "from interest form", #5985), the votes, and Vote and Extend bid. The snapshot it was posted
 * with has no votes and its bid is "none" forever, so nothing live is drawn
 * until the candidate is read. Which controls show, the bid's word and the
 * tally are `rushCardControls`, `rushCardBadgeLabel` and `rushCardTally` in
 * `@repo/hooks`, today's cards' and the phone's rules: a control the
 * viewer's role can't use is left out, and voter names are never drawn.
 *
 * Both writes are paid even from chat, which is free (#841): held while the
 * chapter loads, refused with the reason on a lapsed chapter or offline
 * (`usePaidWriteHold`, the task card's gate). While Recruitment is known to
 * be off the card offers nothing (`useChapterModules`), and a gate's refusal
 * is told in a member's words (`rushCardGateRefusal`).
 */
export function RushCard({
  message,
  payload,
}: {
  message: ChatMessage;
  payload: RushPayload;
}) {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const read = useRushCandidate(
    canReadCardRushCandidate(permissions) ? payload.candidate_id : undefined,
  );
  const vote = useVoteRushCandidate();
  const bid = useBidRushCandidate();
  const chapter = useCurrentChapter();
  const modules = useChapterModules();
  const { hold, loading } = usePaidWriteHold();

  const live = readLiveRushCandidate(read.data);
  const label = vocab("recruitment", memberViewVocabulary(chapter.data));
  const recruitmentOff =
    modules.status === "ready" && !modules.isEnabled("rush");
  const controls = rushCardControls({ live, recruitmentOff, permissions });
  const busy =
    message._status !== "confirmed" ||
    loading ||
    vote.isPending ||
    bid.isPending;
  const tally = live
    ? rushCardTally(live)
    : read.isError
      ? RUSH_CARD_TALLY_ERROR
      : null;
  const onFailure = (fallback: string) => ({
    onError: (error: unknown) =>
      toast({
        line: rushCardGateRefusal(error) ?? errorCopy(error, fallback),
        track: "rush-card: rush card gate refusal",
      }),
  });

  return (
    <CardShell>
      <CardType>
        {live ? CHAT_CARD_WORDS.typed(label, rushCardBadgeLabel(live)) : label}
      </CardType>
      <CardTitle text={live?.display_name ?? payload.display_name} />
      <CardLine>
        {payload.from_interest_form ? (
          MORE_CARD_WORDS.fromInterestFormAfter
        ) : (
          <EmojiText
            text={MORE_CARD_WORDS.addedByAfter(payload.added_by_name)}
          />
        )}
        {tally ? ` · ${tally}` : null}
      </CardLine>
      {controls.length > 0 ? (
        <div className="fr:mt-2.5 fr:flex fr:flex-wrap fr:gap-2">
          {controls.includes("vote") ? (
            <Button
              size="small"
              unmet={hold}
              pending={busy}
              onClick={() =>
                vote.mutate(
                  payload.candidate_id,
                  onFailure(MORE_CARD_WORDS.voteFailed),
                )
              }
            >
              {MORE_CARD_WORDS.vote}
            </Button>
          ) : null}
          {controls.includes("voted") ? (
            // What the viewer did, not an action: there is no unvote.
            <Button size="small" variant="quietOn" disabled>
              <S.check aria-hidden="true" className="fr:size-icon-small" />
              {MORE_CARD_WORDS.voted}
            </Button>
          ) : null}
          {controls.includes("bid") ? (
            <Button
              size="small"
              unmet={hold}
              pending={busy}
              onClick={() =>
                bid.mutate(
                  payload.candidate_id,
                  onFailure(MORE_CARD_WORDS.bidFailed),
                )
              }
            >
              {RUSH_BID_WORDS.extend}
            </Button>
          ) : null}
        </div>
      ) : null}
    </CardShell>
  );
}
