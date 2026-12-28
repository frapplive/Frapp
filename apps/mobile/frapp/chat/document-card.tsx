import { StyleSheet, Text, View } from "react-native";
import { sharedRecordShown, useRecordMention } from "@repo/hooks";
import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { COMPOSER_CARD_WORDS, recordMentionToken } from "@repo/validation";
import {
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import { color, space, text } from "@repo/theme/phone";
import { Symbol } from "@repo/ui/phone/symbol";
import { openBodyLink } from "./open-link";
import { LinkButton } from "@repo/ui/phone/link-button";

/**
 * A document sent with Send in chat (#8187; the Send in chat design, Paul
 * 2026-12-17, board "The document card"), web's `DocumentCard` on the
 * phone. Each reader asks for its name (`useRecordMention`), so the card
 * reads as that reader may see it: the name, its folder and Open to one who
 * can open it; a lock and "Private document" to one who can't, who never
 * learns the name; "Removed document" once it is gone. The note the sender
 * typed is the row's, drawn with the card as any card's note is.
 *
 * Open goes where the document's pill goes (`openBodyLink` on its token).
 */
export function DocumentCard({ payload }: { payload: SharedRecordPayload }) {
  const read = useRecordMention({ kind: "document", id: payload.record_id });
  const shown = sharedRecordShown("document", read.data);
  const ok = shown.state === "ok";
  return (
    <ChatCard>
      <View testID={`document-card-${shown.state}`} style={styles.face}>
        {/* The mark the waiting card wore, a lock for a reader who can't
            open it. */}
        <Symbol
          name={shown.state === "hidden" ? "lock" : "document"}
          tint={color.textMuted}
        />
        <View style={styles.words}>
          {ok ? <CardType>{COMPOSER_CARD_WORDS.document}</CardType> : null}
          {ok ? (
            <CardTitle text={shown.title} />
          ) : (
            <Text
              style={[
                styles.quiet,
                shown.state === "loading" && styles.loading,
              ]}
            >
              {shown.title}
            </Text>
          )}
          {shown.line ? <CardLine>{shown.line}</CardLine> : null}
        </View>
        {ok ? (
          <LinkButton
            label={COMPOSER_CARD_WORDS.openDocument}
            onPress={() =>
              openBodyLink(recordMentionToken("document", payload.record_id))
            }
          />
        ) : null}
      </View>
    </ChatCard>
  );
}

const styles = StyleSheet.create({
  face: { flexDirection: "row", alignItems: "flex-start", gap: space[2.5] },
  words: { flex: 1, minWidth: 0 },
  quiet: { ...text("body", "semibold"), color: color.textMuted },
  loading: { color: color.textFaint },
});
