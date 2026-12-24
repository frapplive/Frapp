"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { components } from "@repo/api-sdk";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import {
  COMPOSER_CARD_WORDS,
  EVENT_INVITE_WORDS,
  joinNamesCapped,
} from "@repo/validation";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";
import { eventsQueryKey } from "./use-events";

/** Who in a conversation was left out of an event (`GET /v1/events/{id}/channel-reach`). */
export type EventChannelReach = components["schemas"]["EventChannelReachDto"];

/**
 * Who in a conversation an event doesn't invite (#8279), asked before a
 * waiting event is sent there: they'll see a private event, so the box says
 * so, and offers Invite to a member who may add them. Off until both ids are
 * set. Under the chapter's events key, so an event write (an Invite above
 * all) re-reads it.
 */
export function useEventChannelReach(
  eventId: string | null | undefined,
  channelId: string | null | undefined,
) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: [
      ...eventsQueryKey(chapterId),
      "channel-reach",
      eventId,
      channelId,
    ],
    queryFn: async ({ signal }): Promise<EventChannelReach> => {
      const { data, error } = await client.GET(
        "/v1/events/{id}/channel-reach",
        {
          signal,
          params: { path: { id: eventId! }, query: { channel_id: channelId! } },
        },
      );
      if (error) throw error;
      return data as EventChannelReach;
    },
    staleTime: 30_000,
    enabled: Boolean(eventId && channelId),
  });
}

/**
 * Adds people to an event's invite list (#8279, `POST /v1/events/{id}/invite`),
 * optional or required, and sends them the usual invite. Re-reads the
 * chapter's events, which carries the reach line, so it clears.
 */
export function useInviteToEvent() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  return useMutation({
    mutationKey: ["events", "invite"],
    mutationFn: async ({
      eventId,
      userIds,
      as,
    }: {
      eventId: string;
      userIds: readonly string[];
      as: "optional" | "required";
    }) => {
      const { data, error } = await client.POST("/v1/events/{id}/invite", {
        params: { path: { id: eventId } },
        body: { user_ids: [...userIds], as },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: eventsQueryKey(chapterId),
      });
    },
  });
}

/** The line over a waiting event that leaves someone here out, and its button. */
export interface EventReachNotice {
  line: string;
  /**
   * `invite`: one person, and the sender may add them. `seeWho`: several,
   * listed in the sheet, which offers Invite where the sender may. `null`:
   * one person the sender can't add; the line is all there is.
   */
  action: "invite" | "seeWho" | null;
}

/**
 * What the box says over a waiting event (#8279): nothing when nobody here
 * was left out of it, whomever the Events switches leave out (#8816); one
 * person by name; more counted against everyone here.
 * Sending is never held: those left out see a private event.
 */
export function eventReachNotice(
  reach: EventChannelReach | undefined,
  nameOf: (userId: string) => string,
): EventReachNotice | null {
  if (!reach || reach.left_out.length === 0) return null;
  const [only] = reach.left_out;
  if (reach.left_out.length === 1 && only) {
    return {
      line: COMPOSER_CARD_WORDS.personNotInvited(nameOf(only)),
      action: reach.can_invite ? "invite" : null,
    };
  }
  return {
    line: COMPOSER_CARD_WORDS.someNotInvited(
      reach.left_out.length,
      reach.members,
    ),
    action: "seeWho",
  };
}

/** Names the Invite sheet lists before folding the rest into "and N more". */
const INVITE_NAMES_SHOWN = 6;

/** What the Invite sheet (#8279) says, on web and the phone. */
export interface EventInviteSheet {
  /** The person by name, or "3 people". */
  who: string;
  title: string;
  /** The title for a one-line head (the phone sheet's): the event goes under it. */
  shortTitle: string;
  /** What a sender who can't invite reads: what the people left out see. */
  line: string | null;
  /** "Not invited: Ana, Ben and 2 more" when several are left out. */
  names: string | null;
  /** The commit, "Invite Zach Hill"; `null` for a sender who can't invite. */
  commit: string | null;
  /** Whether Required is offered beside Optional. */
  canRequire: boolean;
  /** Who it would invite: everyone here the event leaves out. */
  userIds: readonly string[];
}

/**
 * The sheet a waiting event's Invite or See who opens (#8279): for a sender
 * who may add people, who and how (Optional, or Required where they may set
 * requirements); for one who can't, only who will see it as private.
 */
export function eventInviteSheet(
  reach: EventChannelReach,
  eventName: string,
  nameOf: (userId: string) => string,
): EventInviteSheet {
  const names = reach.left_out.map(nameOf);
  const many = names.length > 1;
  const who = many ? EVENT_INVITE_WORDS.people(names.length) : (names[0] ?? "");
  const listed = many
    ? EVENT_INVITE_WORDS.names(joinNamesCapped(names, INVITE_NAMES_SHOWN))
    : null;
  if (!reach.can_invite) {
    return {
      who,
      title: EVENT_INVITE_WORDS.seeOnlyTitle(names.length),
      shortTitle: EVENT_INVITE_WORDS.seeOnlyTitle(names.length),
      line: EVENT_INVITE_WORDS.seeOnlyLine,
      names: listed,
      commit: null,
      canRequire: false,
      userIds: reach.left_out,
    };
  }
  return {
    who,
    title: EVENT_INVITE_WORDS.title(who, eventName),
    shortTitle: EVENT_INVITE_WORDS.titleShort(who),
    line: null,
    names: listed,
    commit: EVENT_INVITE_WORDS.inviteWho(who),
    canRequire: reach.can_require,
    userIds: reach.left_out,
  };
}

/**
 * The line at a waiting card's foot about who here won't see it whole, and
 * the button that fixes it where the sender may (#8187, #8279): web's and
 * the phone's `WaitingCard` draw it the same way.
 */
export type WaitingCardWarn = {
  line: string;
  action?: { label: string; onPress: () => void } | null;
};

/**
 * What a waiting card's foot says, on both apps: an event's "Zach isn't
 * invited…" with Invite or See who (#8279); for an event made here that
 * someone was left out of, that some may see it as private (it doesn't exist
 * yet, so who isn't known); else a document's "2 of 30 here can't open this"
 * (#8187); else nothing.
 */
export function waitingCardWarn(input: {
  card: ComposerCard | null;
  event: EventReachNotice | null;
  document: { members: number; cant_open: number } | undefined;
  /** Opens the Invite dialog or sheet. */
  onInvite: () => void;
}): WaitingCardWarn | null {
  const { card, event, document } = input;
  if (event) {
    return {
      line: event.line,
      action: event.action
        ? {
            label:
              event.action === "invite"
                ? COMPOSER_CARD_WORDS.invite
                : COMPOSER_CARD_WORDS.seeWho,
            onPress: input.onInvite,
          }
        : null,
    };
  }
  if (card?.send.via === "event" && card.send.leavesOut) {
    return { line: COMPOSER_CARD_WORDS.madeNotInvited };
  }
  if (document && document.cant_open > 0) {
    return {
      line: COMPOSER_CARD_WORDS.cantOpen(document.cant_open, document.members),
    };
  }
  return null;
}

/** The event a waiting card shares, whose reach the box asks for. */
export function sharedEventIdOf(card: ComposerCard | null): string | null {
  return card?.send.via === "shareEvent" ? card.send.eventId : null;
}
