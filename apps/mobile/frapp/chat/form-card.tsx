import { StyleSheet, View } from "react-native";
import { isCardClosed } from "@repo/chat-core/card-closing";
import {
  formAnsweredState,
  formCardAction,
  formDeadlineLine,
  formQuestionCountLine,
  type FormPayload,
} from "@repo/chat-core/forms";
import { cardFacts } from "@repo/chat-core/card-lines";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { CHAT_CARD_WORDS } from "@repo/validation";
import { useOwnFormResponse } from "@/lib/chat/use-own-form-response";
import { color, space } from "../theme";
import { emojiText } from "../ui/emoji";
import { CardLine, CardShell, CardTitle, CardType } from "../ui/message-card";
import { Symbol } from "../ui/symbol";
import { MORE_CARD_WORDS } from "./card-words";

/**
 * A form in a conversation (`kind: "form"`, #3926 step 3), today's phone
 * card in the new look (R6Cards): its title, its details, how many
 * questions it asks and when it closes, and whether the viewer has sent
 * their answers, which is their own read of the form-response route
 * (`useOwnFormResponse`, the key the form page writes to). Answers are never
 * on the card. Reading and the words are `@repo/chat-core/forms`.
 */
export function FormCard({
  message,
  payload,
}: {
  message: ChatMessage;
  payload: FormPayload;
}) {
  const now = useNow();
  const confirmed = message._status === "confirmed";
  const own = useOwnFormResponse(message.id, confirmed);
  const closed = isCardClosed(payload, now);
  const answered = formCardAction(formAnsweredState(own.data), closed).done;

  return (
    <CardShell>
      <CardType>
        {closed
          ? CHAT_CARD_WORDS.typed(MORE_CARD_WORDS.form, CHAT_CARD_WORDS.closed)
          : MORE_CARD_WORDS.form}
      </CardType>
      <CardTitle text={payload.title} />
      {payload.description ? (
        <CardLine>{emojiText(payload.description, "meta")}</CardLine>
      ) : null}
      <CardLine style={styles.facts}>
        {cardFacts(
          formQuestionCountLine(payload),
          // "Closed" is the type line's already.
          closed ? null : formDeadlineLine(payload, now),
        )}
      </CardLine>
      {answered ? (
        <View testID="form-answered" style={styles.answered}>
          <Symbol name="check" size="small" />
          <CardLine style={styles.answeredLine}>
            {MORE_CARD_WORDS.formAnswered}
          </CardLine>
        </View>
      ) : null}
      {/* #7590 part 3b: Fill and Responses open the form screens */}
    </CardShell>
  );
}

const styles = StyleSheet.create({
  facts: { marginTop: space[1] },
  answered: {
    marginTop: space[1.5],
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  answeredLine: { color: color.text },
});
