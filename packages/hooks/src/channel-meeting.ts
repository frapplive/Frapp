"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { codeOf, randomClientId, type components } from "@repo/api-sdk";
import { formatEventDayOwner, formatEventStartsAt } from "@repo/formatting";
import {
  AGENDA_LOCKED_COPY,
  AGENDA_STALE_COPY,
  EVENT_AGENDA_ITEM_MAX,
  EVENT_AGENDA_MAX,
  agendaCheckOffOpen,
  isDirectChannel,
  normalizeAgendaText,
  readEventAgenda,
  type EventAgendaItem,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import { EVENT_FORM_LABELS } from "@repo/chat-core/event-form";
import { useChannels } from "./use-chat";
import { eventsQueryKey } from "./use-events";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * A channel's next meeting in its header, and adding a chat message to that
 * meeting's agenda (#7689, `spec/behavior/events.md` § Shows in a channel).
 * Web's and the phone's new-look chat both read this, so the header, the
 * offer under a message and the menu's row say the same thing on each.
 */

export type ChannelMeetingEvent = components["schemas"]["EventResponseDto"];

export const CHANNEL_MEETING_WORDS = {
  /** The pane beside the chat, and the phone's sheet. */
  paneTitle: "Next meeting",
  openInCalendar: "Open in Calendar",
  /** The header's button, named for a screen reader. */
  opens: (name: string) => `Next meeting: ${name}`,
  now: "Happening now",
  onAgenda: (count: number) => `${count} on the agenda`,
  doneOf: (done: number, total: number) => `${done} of ${total} done`,
  /** The phone's line under a channel's name. */
  meets: (when: string) => `Meets ${when}`,
  meetingNow: "Meeting now",
  /** A message's menu row. */
  addToAgenda: "Add to agenda",
  /** Under your own message: "Add to tomorrow's agenda". */
  offer: (owner: string | null) =>
    owner ? `Add to ${owner} agenda` : "Add to the agenda",
  offerDismiss: "Not for the agenda",
  /** Once it is on: "On tomorrow's agenda". */
  onIt: (owner: string | null) =>
    owner ? `On ${owner} agenda` : "On the agenda",
  /** The toast after the menu's Add: "On the agenda for Committee meeting". */
  added: (name: string) => `On the agenda for ${name}`,
  undo: TOAST_UNDO_WORD,
  /** An agenda row's link back to the message it came from. */
  fromChat: "From chat",
  openMessage: (text: string) => `Open the message "${text}" came from`,
  addFailed: "Couldn't add that to the agenda",
  removeFailed: "Couldn't take that off the agenda",
  nothingToAdd: "That message has no words to put on an agenda",
} as const;

export function channelMeetingsQueryKey(chapterId: string | null | undefined) {
  // Under the events key, so every event write that invalidates the
  // calendar refreshes the headers too.
  return [...eventsQueryKey(chapterId), "channel-meetings"] as const;
}

/**
 * Every channel's next meeting, for the viewer: one read for the whole chat
 * (`GET /v1/events/channel-meetings`), which each header picks its own from.
 */
export function useChannelMeetings(options?: { enabled?: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: channelMeetingsQueryKey(chapterId),
    queryFn: async ({ signal }) => {
      const { data, error } = await client.GET("/v1/events/channel-meetings", {
        signal,
      });
      if (error) throw error;
      return data;
    },
    staleTime: 60_000,
    enabled: (options?.enabled ?? true) && !!chapterId,
  });
}

/** One channel's next meeting, or `null`: none, still loading, or the read failed. */
export function useChannelMeeting(
  channelId: string | null | undefined,
  options?: { enabled?: boolean },
): ChannelMeetingEvent | null {
  const { data } = useChannelMeetings(options);
  return useMemo(
    () =>
      (channelId && data?.find((row) => row.channel_id === channelId)?.event) ||
      null,
    [data, channelId],
  );
}

type MeetingFields = Pick<
  ChannelMeetingEvent,
  "start_time" | "end_time" | "timing" | "start_date" | "end_date"
> & { agenda?: unknown };

/** Whether the meeting is running at `now`. */
export function channelMeetingLive(event: MeetingFields, now: Date): boolean {
  return (
    Date.parse(event.start_time) <= now.getTime() &&
    now.getTime() < Date.parse(event.end_time)
  );
}

/**
 * The header card's second line: "Tomorrow at 6:30 PM · 3 on the agenda",
 * or "Happening now · 2 of 4 done" while it runs. The agenda's part is left
 * off while the agenda is empty.
 */
export function channelMeetingLine(event: MeetingFields, now: Date): string {
  const agenda = readEventAgenda(event.agenda);
  if (channelMeetingLive(event, now)) {
    const done = agenda.filter((item) => item.done).length;
    return agenda.length > 0
      ? `${CHANNEL_MEETING_WORDS.now} · ${CHANNEL_MEETING_WORDS.doneOf(done, agenda.length)}`
      : CHANNEL_MEETING_WORDS.now;
  }
  const when = formatEventStartsAt(event, now) ?? "";
  return agenda.length > 0
    ? `${when} · ${CHANNEL_MEETING_WORDS.onAgenda(agenda.length)}`
    : when;
}

/** "Today", "Tomorrow" and "Yesterday" open a line; mid-line they are lower case. */
function midLine(when: string): string {
  return /^(Today|Tomorrow|Yesterday)\b/.test(when)
    ? when.charAt(0).toLowerCase() + when.slice(1)
    : when;
}

/**
 * The phone's line under the channel's name (Paul, 2026-12-11: "a date and
 * time" in the header itself): "Meets tomorrow at 6:30 PM", or "Meeting
 * now".
 */
export function channelMeetingTitleLine(
  event: MeetingFields,
  now: Date,
): string {
  if (channelMeetingLive(event, now)) return CHANNEL_MEETING_WORDS.meetingNow;
  const when = formatEventStartsAt(event, now);
  return when ? CHANNEL_MEETING_WORDS.meets(midLine(when)) : "";
}

/**
 * A message's words as an agenda item: one line, cut at a word to the
 * item's limit. Empty for a message with no words (a photo, a card).
 */
export function agendaTextFromMessage(content: string | null | undefined) {
  const text = normalizeAgendaText(content ?? "");
  if (text.length <= EVENT_AGENDA_ITEM_MAX) return text;
  const cut = text.slice(0, EVENT_AGENDA_ITEM_MAX - 1);
  const atWord = cut.lastIndexOf(" ");
  return `${(atWord > EVENT_AGENDA_ITEM_MAX / 2 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}

/**
 * Whether a message reads as meeting business, by its words alone (no
 * model): it names the meeting or the agenda, or asks to bring something
 * up. The offer under a message is only a shortcut to the menu's Add to
 * agenda, which is on every message, so a miss costs a press and a false
 * hit one quiet line the member can close.
 */
export function messageReadsAsMeetingBusiness(
  content: string | null | undefined,
): boolean {
  return /\b(agenda|meeting|bring (this|that|it|up)|discuss|talk about (this|that|it)|vote on)\b/i.test(
    content ?? "",
  );
}

/** How long after sending the offer stays under a message. */
export const AGENDA_OFFER_MINUTES = 30;

/** Messages whose offer the member closed, for this visit. */
const dismissed = new Set<string>();
const listeners = new Set<() => void>();
let dismissedVersion = 0;

function subscribeDismissed(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Closes the offer under a message; it doesn't come back this visit. */
export function dismissAgendaOffer(messageId: string): void {
  dismissed.add(messageId);
  dismissedVersion += 1;
  listeners.forEach((listener) => listener());
}

/** Test-only: forgets every closed offer. */
export function resetAgendaOffersForTests(): void {
  dismissed.clear();
  dismissedVersion += 1;
}

type OfferMessage = {
  id: string;
  sender_id?: string | null;
  content?: string | null;
  created_at: string;
  is_deleted?: boolean | null;
  thread_root_id?: string | null;
  kind?: string | null;
};

/** The agenda item a message is already on, if any. */
export function agendaItemOfMessage(
  event: { agenda?: unknown } | null,
  messageId: string,
): EventAgendaItem | null {
  if (!event) return null;
  return (
    readEventAgenda(event.agenda).find(
      (item) => item.from_message?.message_id === messageId,
    ) ?? null
  );
}

/**
 * What a row draws under a message about the channel's next meeting:
 * `added` once the message is on its agenda ("On tomorrow's agenda"),
 * `offer` under the viewer's own recent message that reads as meeting
 * business ("Add to tomorrow's agenda"), else nothing. Never in a thread,
 * on a deleted message, or once the meeting has started.
 */
export function agendaOfferFor(
  message: OfferMessage,
  input: {
    meeting: ChannelMeetingEvent | null;
    viewerId: string | null | undefined;
    now: Date;
    dismissed: (messageId: string) => boolean;
  },
): { state: "offer" | "added"; label: string } | null {
  const { meeting, now } = input;
  if (!meeting || message.is_deleted) return null;
  const owner = formatEventDayOwner(meeting, now);
  if (agendaItemOfMessage(meeting, message.id)) {
    return { state: "added", label: CHANNEL_MEETING_WORDS.onIt(owner) };
  }
  if (
    !input.viewerId ||
    message.sender_id !== input.viewerId ||
    message.thread_root_id ||
    (message.kind && message.kind !== "text") ||
    agendaCheckOffOpen(meeting.start_time, now) ||
    readEventAgenda(meeting.agenda).length >= EVENT_AGENDA_MAX ||
    input.dismissed(message.id) ||
    now.getTime() - Date.parse(message.created_at) >
      AGENDA_OFFER_MINUTES * 60_000 ||
    !messageReadsAsMeetingBusiness(message.content) ||
    !agendaTextFromMessage(message.content)
  ) {
    return null;
  }
  return { state: "offer", label: CHANNEL_MEETING_WORDS.offer(owner) };
}

/** Which offers the member closed this visit, as a stable reader. */
export function useDismissedAgendaOffers(): (messageId: string) => boolean {
  const version = useSyncExternalStore(
    subscribeDismissed,
    () => dismissedVersion,
    () => dismissedVersion,
  );
  return useMemo(
    () => (messageId: string) => dismissed.has(messageId),
    // A new reader each time the set changes, so rows redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [version],
  );
}

/** What a refused add or removal says. */
export function agendaItemProblem(
  error: unknown,
  action: "add" | "remove",
): string {
  switch (codeOf(error)) {
    case "event.agenda_locked":
      return AGENDA_LOCKED_COPY;
    case "event.agenda_stale":
      return AGENDA_STALE_COPY;
    default:
      return action === "add"
        ? CHANNEL_MEETING_WORDS.addFailed
        : CHANNEL_MEETING_WORDS.removeFailed;
  }
}

/**
 * Adds an item to a meeting's agenda as the viewer, and takes one of
 * theirs off (`POST` and `DELETE /v1/events/:id/agenda-items`): anyone
 * invited may. The answer is the event as saved, which replaces the open
 * event page's copy; the calendar and every channel header read again.
 */
export function useAgendaItems() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const chapterId = useActiveChapterId();
  const landed = (event: ChannelMeetingEvent) => {
    queryClient.setQueryData(
      [...eventsQueryKey(chapterId), event.id],
      (held: unknown) =>
        held && typeof held === "object" ? { ...held, ...event } : held,
    );
    return queryClient.invalidateQueries({
      queryKey: eventsQueryKey(chapterId),
    });
  };
  const add = useMutation({
    mutationKey: ["events", "agenda-item-add"],
    mutationFn: async (input: {
      eventId: string;
      text: string;
      /** The item's id; made here when left out. */
      id?: string;
      fromMessage?: { channel_id: string; message_id: string };
    }) => {
      const id = input.id ?? randomClientId();
      const { data, error } = await client.POST(
        "/v1/events/{id}/agenda-items",
        {
          params: { path: { id: input.eventId } },
          body: {
            id,
            text: input.text,
            ...(input.fromMessage ? { from_message: input.fromMessage } : {}),
          },
        },
      );
      if (error) throw error;
      return { event: data, itemId: id };
    },
    onSuccess: ({ event }) => landed(event),
  });
  const remove = useMutation({
    mutationKey: ["events", "agenda-item-remove"],
    mutationFn: async (input: { eventId: string; itemId: string }) => {
      const { data, error } = await client.DELETE(
        "/v1/events/{id}/agenda-items/{itemId}",
        { params: { path: { id: input.eventId, itemId: input.itemId } } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (event) => landed(event),
  });
  return { add, remove };
}

/** Whether a message can go on the channel's next meeting's agenda now. */
export function canAddMessageToAgenda(
  meeting: ChannelMeetingEvent | null,
  now: Date,
  message: { id: string; is_deleted?: boolean | null },
  text: string | null | undefined,
): boolean {
  return (
    !!meeting &&
    Date.parse(meeting.end_time) > now.getTime() &&
    !message.is_deleted &&
    !!agendaTextFromMessage(text) &&
    !agendaItemOfMessage(meeting, message.id)
  );
}

/**
 * Puts a chat message on the channel's next meeting's agenda and says so
 * in a toast with Undo: the menu's "Add to agenda" and the offer under a
 * message, on web and on the phone. `toast` is the app's own.
 */
export function useMessageToAgenda(input: {
  channelId: string;
  meeting: ChannelMeetingEvent | null;
  toast: (toast: {
    line: string;
    track?: string;
    action?: { label: string; onAction: () => void };
  }) => void;
}): {
  add: (message: { id: string }, text: string | null | undefined) => void;
  /** The message whose add is on its way. */
  addingFrom: string | null;
} {
  const { channelId, meeting, toast } = input;
  const items = useAgendaItems();
  const { mutate: addItem } = items.add;
  const { mutate: removeItem } = items.remove;
  const add = useCallback(
    (message: { id: string }, content: string | null | undefined) => {
      if (!meeting) return;
      const text = agendaTextFromMessage(content);
      if (!text) {
        toast({ line: CHANNEL_MEETING_WORDS.nothingToAdd });
        return;
      }
      addItem(
        {
          eventId: meeting.id,
          text,
          fromMessage: { channel_id: channelId, message_id: message.id },
        },
        {
          onSuccess: ({ itemId }) =>
            toast({
              line: CHANNEL_MEETING_WORDS.added(meeting.name),
              track: "channel-meeting: added",
              action: {
                label: CHANNEL_MEETING_WORDS.undo,
                onAction: () =>
                  removeItem(
                    { eventId: meeting.id, itemId },
                    {
                      onError: (error) =>
                        toast({
                          line: agendaItemProblem(error, "remove"),
                          track: "channel-meeting: agenda item problem",
                        }),
                    },
                  ),
              },
            }),
          onError: (error) =>
            toast({
              line: agendaItemProblem(error, "add"),
              track: "channel-meeting: agenda item problem",
            }),
        },
      );
    },
    [meeting, channelId, addItem, removeItem, toast],
  );
  return {
    add,
    addingFrom: items.add.isPending
      ? (items.add.variables?.fromMessage?.message_id ?? null)
      : null,
  };
}

type ShowsInChannel = { id: string; name: string; type: string };

/** The Shows in picker's value for "the same people rule decides". */
export const SHOWS_IN_AUTO = "auto";

/**
 * The event form's Shows in choices (#7689): the rule's own pick first,
 * then the chapter's channels the viewer reads, never a direct
 * conversation. The server refuses a channel the viewer can't read.
 */
export function useShowsInOptions(): { value: string; label: string }[] {
  const { data } = useChannels();
  return useMemo(
    () => [
      { value: SHOWS_IN_AUTO, label: EVENT_FORM_LABELS.showsInAuto },
      ...(Array.isArray(data) ? (data as ShowsInChannel[]) : [])
        .filter((channel) => !isDirectChannel(channel))
        .map((channel) => ({ value: channel.id, label: `# ${channel.name}` })),
    ],
    [data],
  );
}
