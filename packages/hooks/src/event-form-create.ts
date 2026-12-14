import { eventCardOutcomeCopy } from "@repo/chat-core/dispatch";
import {
  EVENT_FORM_LABELS,
  eventFormCardFor,
  eventFormNoCardLine,
  type EventFormBody,
  type EventFormTemplateOpening,
} from "@repo/chat-core/event-form";
import { CREATE_CARD_WORDS } from "@repo/validation";
import { errorCopy } from "./error-copy";
import { EVENT_CREATE_UNCONFIRMED } from "./use-events";

/** What `createEventFromForm` sends: the form's body, with its card's keys. */
export type EventFormCreateBody = EventFormBody & {
  channel_id?: string;
  client_message_id?: string;
};

/** How a New event create ended. */
export interface EventFormCreateOutcome {
  /** The words under Create when it stays open, or `null` when it closes. */
  problem: string | null;
  /** The new event's id, when the server answered with one. */
  eventId: string | null;
}

/**
 * The new app's New event create that `useCreateEvent` makes itself, on web
 * (`apps/web/frapp/events/event-form.tsx`) and the phone
 * (`apps/mobile/frapp/events/event-form-screen.tsx`), so the two can't
 * drift. A Find a time's Schedule (`template`, #7590) posts its event's card
 * with the create, keyed so the conversation's placeholder becomes it
 * (`trackEventCard`), as legacy's editor does:
 *
 * - created, its card posted: the placeholder becomes the card;
 * - created, its card not posted (`card_posted: false`): the placeholder
 *   becomes the durable row (`lost()`) and the toast says so;
 * - refused: the placeholder goes (`failed()`) and the form says why;
 * - the answer lost (`EVENT_CREATE_UNCONFIRMED`): the outcome is unknown, so
 *   the placeholder goes (`failed()`, as legacy and chat-core's `postEvent`
 *   do for any throw), and a lasting toast says to check the calendar rather
 *   than inviting a second (#1717). The form closes.
 */
export async function createEventFromForm(
  body: EventFormBody,
  {
    cardIn,
    template,
    create,
    toast,
  }: {
    /** The conversation the event's card would go to, or `null`. */
    cardIn: string | null;
    template?: EventFormTemplateOpening;
    create: (body: EventFormCreateBody) => Promise<unknown>;
    toast: (note: { line: string; lasting?: boolean }) => void;
  },
): Promise<EventFormCreateOutcome> {
  const card = cardIn ? eventFormCardFor(body) : null;
  const tracked =
    template && cardIn && card === "card"
      ? template.track(cardIn, body.name)
      : null;
  try {
    const created = (await create(
      tracked && cardIn
        ? {
            ...body,
            channel_id: cardIn,
            client_message_id: tracked.clientMessageId,
          }
        : body,
    )) as { id?: unknown; card_posted?: unknown } | null | undefined;
    const cardLost = tracked !== null && created?.card_posted === false;
    if (cardLost) tracked.lost();
    toast({
      line:
        card && card !== "card"
          ? eventFormNoCardLine(body.name, card)
          : ((cardLost
              ? eventCardOutcomeCopy(body.name, {
                  cardKeptOut: false,
                  cardLost: true,
                })
              : null) ?? EVENT_FORM_LABELS.created(body.name)),
    });
    return {
      problem: null,
      eventId: typeof created?.id === "string" ? created.id : null,
    };
  } catch (error) {
    tracked?.failed();
    if (error instanceof Error && error.message === EVENT_CREATE_UNCONFIRMED) {
      toast({ line: EVENT_CREATE_UNCONFIRMED, lasting: true });
      return { problem: null, eventId: null };
    }
    return {
      problem: errorCopy(error, CREATE_CARD_WORDS.postFailed),
      eventId: null,
    };
  }
}
