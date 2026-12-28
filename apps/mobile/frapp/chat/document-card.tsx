import { sharedRecordShown, useRecordMention } from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import type { SharedRecordPayload } from "@repo/chat-core/card-lines";
import { COMPOSER_CARD_WORDS, recordMentionToken } from "@repo/validation";
import { CardThing } from "@repo/ui/phone/chat-card";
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
  const coming = onFirstTry(read);
  return (
    <CardThing
      symbol={shown.state === "hidden" ? "lock" : "document"}
      read={shown.state}
      type={ok || coming ? COMPOSER_CARD_WORDS.document : undefined}
      coming={coming}
      title={shown.title}
      line={shown.line}
      end={
        ok ? (
          <LinkButton
            label={COMPOSER_CARD_WORDS.openDocument}
            onPress={() =>
              openBodyLink(recordMentionToken("document", payload.record_id))
            }
          />
        ) : null
      }
    />
  );
}
