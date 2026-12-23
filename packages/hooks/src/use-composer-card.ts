import { useEffect, useRef, useState } from "react";
import {
  composerCardOfflineHold,
  composerCardSendError,
  type ComposerCard,
  type sendComposerCard,
} from "@repo/chat-core/composer-card";
import type { CardNote } from "@repo/chat-core/dispatch";
import { takeStagedCard } from "@repo/chat-core/staged-card";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { useWaitingCard } from "./create-drafts";
import { useDocumentChannelReach } from "./use-documents";
import {
  eventReachNotice,
  sharedEventIdOf,
  useEventChannelReach,
  waitingCardWarn,
} from "./use-event-reach";
import type { SaysToasts } from "./use-failure-line";

/**
 * The card waiting in a conversation's box (#8187), on web and the phone:
 * made with the plus, or an existing task, event, document or posted minutes
 * sent here from its own menu (Send in chat). It is kept with the
 * conversation's words while the member is elsewhere, and goes with them on
 * Send. Each app draws it, and opens its form or its page.
 */
export function useComposerCard(input: {
  channelId: string;
  viewerId: string | null;
  canPost: boolean;
  /** This conversation is the one on screen, so it takes a card sent here. */
  inFront: boolean;
  isOffline: boolean;
  /** Another thing holds the box (a reply, an edit, a forward). */
  covered: boolean;
  nameOf: (userId: string) => string;
  sendCard: (
    card: ComposerCard,
    note: CardNote | null,
  ) => ReturnType<typeof sendComposerCard>;
  toasts: Pick<SaysToasts, "toast" | "errorToast">;
  /** What the app's analytics call the toast a sent card's warning shows. */
  warningTrack: string;
  /** Error reporting, for a card the outbox refused. */
  report: (cause: unknown, tags: { chat_send: "composer_card" }) => void;
}) {
  const { channelId, viewerId, canPost, inFront, nameOf } = input;
  const { toast, errorToast } = input.toasts;
  const [card, setCard] = useWaitingCard<ComposerCard>(viewerId, channelId);

  // Picked in the item's own menu, taken once as this conversation comes to
  // the front (`staged-card`). Where the member can't post, it says so.
  const take = useRef<(staged: ComposerCard) => void>(() => undefined);
  useEffect(() => {
    take.current = (staged) => {
      if (canPost) setCard(staged);
      else errorToast({ line: COMPOSER_CARD_WORDS.unavailable });
    };
  });
  useEffect(() => {
    if (!inFront) return;
    const staged = takeStagedCard(channelId);
    if (staged) take.current(staged);
  }, [channelId, inFront]);

  // A document's "2 of 30 here can't open this": sending it never changes
  // who can, so the box says so before Send.
  const documentReach = useDocumentChannelReach(
    card?.kind === "document" ? card.recordId : null,
    channelId,
  ).data;
  // An event's "Zach isn't invited, so it shows as a private event."
  // (#8279), with Invite for a sender who may add them.
  const eventId = sharedEventIdOf(card);
  const eventReach = useEventChannelReach(eventId, channelId).data;
  const notice = eventReachNotice(eventReach, nameOf);
  const [inviting, setInviting] = useState(false);

  return {
    card,
    setCard,
    /** What the card's foot says about who here won't see it whole. */
    warn: waitingCardWarn({
      card,
      event: notice,
      document: documentReach,
      onInvite: () => setInviting(true),
    }),
    /** Why Send waits offline: a task, event or shared card has no outbox. */
    hold:
      card && input.isOffline && !input.covered
        ? composerCardOfflineHold(card)
        : null,
    /** The Invite dialog or sheet, while a shared event waits. */
    invite:
      eventId && eventReach
        ? {
            open: inviting && notice !== null,
            onClose: () => setInviting(false),
            eventId,
            eventName: card?.face.title ?? "",
            reach: eventReach,
            nameOf,
          }
        : null,
    /** Sends the card with the words under it; throws why it didn't go. */
    send: async (
      note: string,
      mentionPicks: CardNote["mentionPicks"],
    ): Promise<void> => {
      if (!card) return;
      const answer = await input.sendCard(card, {
        content: note,
        mentionPicks,
      });
      if (!answer.ok) {
        // An outbox refusal's cause goes to error reporting, as the poll
        // form's did.
        if ("cause" in answer && answer.cause) {
          input.report(answer.cause, { chat_send: "composer_card" });
        }
        throw composerCardSendError(answer);
      }
      if ("warning" in answer && answer.warning) {
        toast({
          line: answer.warning,
          track: input.warningTrack,
          lasting: true,
        });
      }
      setCard(null);
    },
  };
}
