import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { isCardClosed } from "@repo/chat-core/card-closing";
import { isFormCreator } from "@repo/chat-core/form-responses";
import {
  formAnsweredState,
  formCardButtons,
  formDeadlineLine,
  formQuestionCountLine,
  type FormPayload,
} from "@repo/chat-core/forms";
import { cardFacts } from "@repo/chat-core/card-lines";
import type { ChatMessage } from "@repo/chat-core/types";
import { useNow } from "@repo/hooks";
import { CHAT_CARD_WORDS, MORE_CARD_WORDS } from "@repo/validation";
import { useOwnFormResponse } from "@repo/hooks/own-form-response";
import { ChatCard } from "@repo/ui/phone/chat-card";
import { formPath } from "../shell/places";
import { color, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { emojiText } from "@repo/ui/phone/emoji";
import { CardLine, CardTitle, CardType } from "../ui/message-card";
import { Symbol } from "@repo/ui/phone/symbol";
import { rememberFormRow } from "./form-rows";
import type { RowKit } from "./row-kit";

/**
 * A form in a conversation (`kind: "form"`, #3926 step 3), today's phone
 * card in the new look (R6Cards): its title, its details, how many
 * questions it asks and when it closes, and whether the viewer has sent
 * their answers, which is their own read of the form-response route
 * (`useOwnFormResponse`, the key the form page writes to). Answers are never
 * on the card. Reading and the words are `@repo/chat-core/forms`.
 *
 * Its buttons push the form's screens over the conversation
 * (`form-screen.tsx`, #7590 part 3b), the same buttons web's card draws
 * (`formCardButtons`): everyone's one (Open while their answers load, then
 * Fill out or Edit your answers, and View or View your answers once it is
 * closed), and Responses for the member who posted it, the only one the API
 * shows them to.
 */
export function FormCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: FormPayload;
  kit: RowKit;
}) {
  const now = useNow();
  const router = useRouter();
  const confirmed = message._status === "confirmed";
  const own = useOwnFormResponse(message.id, confirmed);
  const closed = isCardClosed(payload, now);
  const buttons = formCardButtons({
    answered: formAnsweredState(own.data),
    closed,
    confirmed,
    // Nothing in the audit log or an archived conversation is answered.
    takesAnswers: kit.act !== null,
    creator: isFormCreator(message, kit.viewerId),
  });
  const answered = buttons.fill.done;
  const open = (view: "fill" | "responses") => {
    rememberFormRow(message);
    router.push(formPath(message.channel_id, message.id, view));
  };

  return (
    <ChatCard>
      <CardType>
        {closed
          ? CHAT_CARD_WORDS.typed(MORE_CARD_WORDS.form, CHAT_CARD_WORDS.closed)
          : MORE_CARD_WORDS.form}
      </CardType>
      <CardTitle text={payload.title} />
      {payload.description ? (
        <CardLine numberOfLines={3}>
          {emojiText(payload.description, "meta")}
        </CardLine>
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
      <View style={styles.buttons}>
        <Button
          track="form-card: fill label"
          label={buttons.fill.label}
          unmet={buttons.fill.unmet}
          onPress={() => open("fill")}
        />
        {buttons.responses ? (
          <Button
            track="form-card: responses label"
            label={buttons.responses.label}
            unmet={buttons.responses.unmet}
            onPress={() => open("responses")}
          />
        ) : null}
      </View>
    </ChatCard>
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
  buttons: {
    marginTop: space[2.5],
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
  },
});
