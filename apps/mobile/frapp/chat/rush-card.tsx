import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { RushPayload } from "@repo/chat-core/cards";
import {
  canReadCardRushCandidate,
  readLiveRushCandidate,
  rushCardBadgeLabel,
  useCurrentChapter,
  useMyPermissions,
  useRushCandidate,
} from "@repo/hooks";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";
import {
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import { prospectPath } from "../shell/places";
import { space } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { useChapterModules } from "./chapter-modules";
import { LinkButton } from "@repo/ui/phone/link-button";

/**
 * A rush candidate added in a conversation (`kind: "rush"`, #3383), today's
 * phone card in the new look (R6Cards). The message is a snapshot of one
 * `/rush add` (the candidate's name and who added them); the bid is the live
 * candidate's, read back through `useRushCandidate`, so the card follows the
 * candidate without the row ever changing.
 *
 * The rules are web's card's too (`@repo/hooks`'s `rush-card.ts`): who may
 * read the candidate, and the type line's badge. Nothing live until the
 * candidate is read, and no link while Recruitment is off
 * (`useChapterModules`). A bid is marked on the prospect's own page, which
 * Open prospect pushes. The type line is the chapter's own word for
 * recruitment (`vocab`).
 */
export function RushCard({ payload }: { payload: RushPayload }) {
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
  const router = useRouter();

  return (
    <ChatCard>
      <CardType>
        {live ? CHAT_CARD_WORDS.typed(word, rushCardBadgeLabel(live)) : word}
      </CardType>
      <CardTitle text={live?.display_name ?? payload.display_name} />
      <CardLine>
        {emojiText(MORE_CARD_WORDS.addedBy(payload.added_by_name), "meta")}
      </CardLine>
      {live && !recruitmentOff ? (
        <View style={styles.link}>
          <LinkButton
            label={MORE_CARD_WORDS.openProspect}
            onPress={() => router.push(prospectPath(live.id))}
          />
        </View>
      ) : null}
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  link: { marginTop: space[2], flexDirection: "row" },
});
