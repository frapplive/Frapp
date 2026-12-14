import type { ChatMessage } from "./types";
import { eventFormDraftOfTimes, type EventFormTemplate } from "./event-form";
import { findTimeEventDraft, readFindTimePayload } from "./find-times";

/*
 * A Find a time's **Schedule** (#6335, #7590), apart from `./find-times`
 * because it fills New event (`./event-form`), which reaches the card's
 * words through `./dispatch`.
 */

/** The card's time that New event links, once the event is made. */
export interface FindTimeScheduleLink {
  channelId: string;
  messageId: string;
  optionId: string;
  /** The card's thread, where it was posted in one. */
  threadRootId: string | null;
}

/** What a Find a time's Schedule opens, and what it links (`findTimeSchedule`). */
export interface FindTimeSchedule {
  template: EventFormTemplate;
  link: FindTimeScheduleLink;
}

/**
 * What a Find a time's **Schedule** opens (#6335, #7590): New event filled
 * in from the card and one of its times (`findTimeEventDraft`), kept under
 * that card and time's own key so it never takes the plus's event draft,
 * posting its event card to the card's conversation as legacy's editor
 * does, and the card's time to link once the event is made
 * (`scheduleFindTime` in `./chat-client`). `null` for a message that isn't
 * a Find a time, or a time it doesn't have.
 */
export function findTimeSchedule(
  message: Pick<
    ChatMessage,
    "id" | "channel_id" | "thread_root_id" | "payload"
  >,
  optionId: string,
  now: Date = new Date(),
): FindTimeSchedule | null {
  const payload = readFindTimePayload(message);
  const option = payload?.options.find((each) => each.id === optionId);
  if (!payload || !option) return null;
  return {
    template: {
      key: `find-time:${message.id}:${optionId}`,
      draft: eventFormDraftOfTimes(findTimeEventDraft(payload, option), now),
      channelId: message.channel_id,
    },
    link: {
      channelId: message.channel_id,
      messageId: message.id,
      optionId,
      threadRootId: message.thread_root_id ?? null,
    },
  };
}

/**
 * What the phone's Find a time card hands New event as it pushes it
 * (#7590): the template and the link, which no address carries. The
 * address carries its key (`?schedule=`). Read, not taken, as
 * `handEventFormPrefill` is, so a render twice over reads it twice; the
 * next Schedule replaces it, and the screen lets it go as it leaves.
 */
let handedSchedule: FindTimeSchedule | null = null;

export function handFindTimeSchedule(schedule: FindTimeSchedule | null): void {
  handedSchedule = schedule;
}

/** The handed Schedule, when it was handed under this key. */
export function handedFindTimeSchedule(
  key: string | null,
): FindTimeSchedule | null {
  return key && handedSchedule?.template.key === key ? handedSchedule : null;
}
