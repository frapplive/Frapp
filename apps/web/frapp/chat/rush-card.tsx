"use client";

import type { RushPayload } from "@repo/chat-core/integrations/payloads";
import {
  canReadCardRushCandidate,
  readLiveRushCandidate,
  rushCardBadgeLabel,
  useCurrentChapter,
  useMyPermissions,
  useRushCandidate,
} from "@repo/hooks";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import {
  CHAT_CARD_WORDS,
  MORE_CARD_WORDS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { ChatCard } from "@repo/ui/web/chat-card";
import { PLACE_PATHS } from "../shell/pages";
import { EmojiText } from "@repo/ui/web/emoji";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import { useChapterModules } from "./chapter-modules";

/**
 * A recruitment candidate posted in a conversation (#7590): the chapter's
 * word for recruitment with where the bid stands, the candidate's name, who
 * added them, and Open prospect, where the bid is marked. The snapshot it was
 * posted with has a bid of "none" forever, so nothing live is drawn until the
 * candidate is read. The bid's word is `rushCardBadgeLabel` in `@repo/hooks`,
 * the phone's rule too. While Recruitment is known to be off the card offers
 * no link (`useChapterModules`).
 */
export function RushCard({ payload }: { payload: RushPayload }) {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  const read = useRushCandidate(
    canReadCardRushCandidate(permissions) ? payload.candidate_id : undefined,
  );
  const chapter = useCurrentChapter();
  const modules = useChapterModules();

  const live = readLiveRushCandidate(read.data);
  const label = vocab("recruitment", memberViewVocabulary(chapter.data));
  const recruitmentOff =
    modules.status === "ready" && !modules.isEnabled("rush");

  return (
    <ChatCard>
      <CardType>
        {live ? CHAT_CARD_WORDS.typed(label, rushCardBadgeLabel(live)) : label}
      </CardType>
      <CardTitle text={live?.display_name ?? payload.display_name} />
      <div className="fr:flex fr:items-center fr:gap-3">
        <CardLine className="fr:min-w-0 fr:flex-1">
          <EmojiText text={MORE_CARD_WORDS.addedBy(payload.added_by_name)} />
        </CardLine>
        {live && !recruitmentOff ? (
          <CardLink
            href={`${PLACE_PATHS.recruitment}?${WEB_ADDRESS_PARAMS.rush.prospect}=${encodeURIComponent(live.id)}`}
          >
            {MORE_CARD_WORDS.openProspect}
          </CardLink>
        ) : null}
      </div>
    </ChatCard>
  );
}
