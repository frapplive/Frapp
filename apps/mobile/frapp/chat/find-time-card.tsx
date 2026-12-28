import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import {
  FIND_TIME_CARD_WORDS,
  findTimeCardView,
  findTimeNames,
  type FindTimeAsk,
} from "@repo/chat-core/find-time-card";
import {
  castAvailability,
  FIND_TIME_ACTION_TYPE,
  type FindTimePayload,
  type PendingFindTimeAnswers,
} from "@repo/chat-core/find-times";
import type { ChatMessage } from "@repo/chat-core/types";
import { useMyPermissions, useNow } from "@repo/hooks";
import {
  can,
  canAll,
  EVENT_CREATE_PERMISSIONS,
  MORE_CARD_WORDS,
  recordMentionToken,
} from "@repo/validation";
import {
  CardButtons,
  CardLine,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import { space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { emojiText } from "@repo/ui/phone/emoji";
import { LinkButton } from "@repo/ui/phone/link-button";
import { TimeAnswers } from "@repo/ui/phone/time-answers";
import { openBodyLink } from "./open-link";
import type { RowKit } from "./row-kit";

/**
 * A Find a time card in a conversation (`kind: "find_time"`, #6335, #9181),
 * web's `FindTimeCard` on the phone: a row per proposed time, each with Yes,
 * If needed and No beside it, how many said each as a line and a bar, and
 * who said what when the time is tapped. A second tap on an answer takes it
 * back, and an answer isn't drawn ahead of the server (`kit.act`).
 *
 * Once answers are in (everyone here has answered, or it closed) the card
 * becomes its event, or asks whoever posted it to make one: the time that
 * won, or a pick between the times left. Everything it says is
 * `findTimeCardView`, one with web's; making the event by hand pushes New
 * event filled in (`kit.scheduleFindTime`). Closing it early is the
 * press-and-hold menu's Close Find a time (`closableCardKind`).
 */
export function FindTimeCard({
  message,
  payload,
  kit,
}: {
  message: ChatMessage;
  payload: FindTimePayload;
  kit: RowKit;
}) {
  const now = useNow();
  const { act, viewerId, readerIds } = kit;
  const permissions = useMyPermissions().data?.permissions;
  // The last tap, until the card catches up (`castAvailability`).
  const pending = useRef<PendingFindTimeAnswers | null>(null);
  const schedule = kit.scheduleFindTime ?? null;
  const view = findTimeCardView({
    message,
    payload,
    viewerId,
    readerIds,
    canAct: act !== null,
    canManageChannels: can("channels:manage", permissions),
    canCreateEvents:
      schedule !== null && canAll(EVENT_CREATE_PERMISSIONS, permissions),
    now,
  });
  const make = (optionId: string) => schedule?.(message, optionId);

  if (view.made) {
    const { eventId, when, counts } = view.made;
    return (
      <ChatCard>
        <CardType>{view.type}</CardType>
        <CardTitle text={payload.title} />
        <CardLine over="near" ink="words">
          {when}
        </CardLine>
        {counts ? <CardLine>{counts}</CardLine> : null}
        <CardButtons>
          <LinkButton
            label={FIND_TIME_CARD_WORDS.viewEvent}
            onPress={() => openBodyLink(recordMentionToken("event", eventId))}
          />
        </CardButtons>
      </ChatCard>
    );
  }

  return (
    <ChatCard>
      <CardType>{view.type}</CardType>
      <CardTitle text={payload.title} />
      {payload.note ? (
        <CardLine>{emojiText(payload.note, "meta")}</CardLine>
      ) : null}
      <TimeAnswers
        facts={view.facts}
        rows={view.rows}
        canAnswer={view.canAnswer}
        onAnswer={(optionId, answer) =>
          act?.(
            message,
            FIND_TIME_ACTION_TYPE,
            castAvailability(view.tally, pending, optionId, answer),
          )
        }
        saidOf={(optionId) =>
          findTimeNames(
            view,
            optionId,
            readerIds,
            viewerId,
            (userId) => kit.nameOf(userId) || MORE_CARD_WORDS.aMember,
          )
        }
        onMake={make}
        foot={view.footer}
      />
      {view.ask ? <Ask ask={view.ask} onMake={make} /> : null}
    </ChatCard>
  );
}

/** What whoever posted it is asked once answers are in. */
function Ask({
  ask,
  onMake,
}: {
  ask: FindTimeAsk;
  onMake: (optionId: string) => void;
}) {
  return (
    <View style={styles.ask}>
      {ask.kind === "make" ? (
        <Button
          variant="main"
          size="small"
          label={FIND_TIME_CARD_WORDS.make}
          onPress={() => onMake(ask.optionId)}
        />
      ) : (
        ask.times.map(({ optionId, label }) => (
          <Button
            key={optionId}
            size="small"
            track="find-time-card: pick"
            label={label}
            says={FIND_TIME_CARD_WORDS.makeAt(label)}
            onPress={() => onMake(optionId)}
          />
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  ask: { alignItems: "flex-start", gap: space[2], marginTop: space[2.5] },
});
