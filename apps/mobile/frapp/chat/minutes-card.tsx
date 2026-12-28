import { useEventTypeColorKey } from "@repo/hooks";
import {
  MINUTES_CARD_WORDS,
  minutesCardLine,
  recordMentionToken,
  type MinutesCardPayload,
} from "@repo/validation";
import {
  CardFoot,
  CardTitle,
  CardType,
  ChatCard,
} from "@repo/ui/phone/chat-card";
import { LinkButton } from "@repo/ui/phone/link-button";
import { openBodyLink } from "./open-link";

/**
 * Posted minutes sent to a conversation (#7285; board R15Meetings, "The card
 * a channel gets"; `spec/behavior/meetings.md` § Sending minutes to a
 * channel), web's minutes card on the phone: "Minutes", the meeting's name,
 * then its day and kind with Open at the end. A link, never the minutes'
 * words, because a conversation can hold people the meeting didn't invite.
 *
 * Its stripe is the event's type colour, read from the event as it is now,
 * as web's is (`useEventTypeColorKey`): the board's yellow is a Chapter
 * meeting's type. Plain where the event can't be read (a member it doesn't
 * invite, whom the API 404s). The day is the reader's own
 * (`minutesCardLine`).
 *
 * Open pushes the event's screen the way an event card's Open event does
 * (`openBodyLink` with the event's mention, `/event?id=…`); the minutes
 * are on its tabs. A member the meeting didn't invite lands on that screen's
 * own "isn't available". Minutes whose event was already deleted when they
 * were sent draw no Open.
 */
export function MinutesCard({ payload }: { payload: MinutesCardPayload }) {
  const eventId = payload.event_id;
  const title = payload.title.trim();
  const stripe = useEventTypeColorKey(eventId) ?? "plain";
  return (
    <ChatCard stripe={stripe}>
      <CardType>{MINUTES_CARD_WORDS.type}</CardType>
      {title ? <CardTitle text={title} /> : null}
      <CardFoot
        end={
          eventId ? (
            <LinkButton
              label={MINUTES_CARD_WORDS.open}
              onPress={() => openBodyLink(recordMentionToken("event", eventId))}
            />
          ) : null
        }
      >
        {minutesCardLine(payload)}
      </CardFoot>
    </ChatCard>
  );
}
