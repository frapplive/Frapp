import { formatEndsLabel } from "@repo/formatting";
import {
  CHAT_CARD_WORDS,
  COMPOSER_CARD_WORDS,
  MINUTES_CARD_WORDS,
  minutesCardDay,
} from "@repo/validation";
import { cardFacts, pollCardType, taskCardFacts } from "./card-lines";
import {
  postEvent,
  postTask,
  sendDocument,
  sendMinutes,
  shareEvent,
  shareTask,
  type CardNote,
  type DispatchResult,
  type EventInput,
  type TaskInput,
} from "./dispatch";
import { postPoll } from "./dispatch";
import type { ChatActionContext } from "./chat-client";
import type { ComposerModel } from "./composer-model";
import { canSendAgain, type ActionFailure } from "./failed-send-notice";
import type { PollPayload } from "./polls";
import {
  closesAtFor,
  POLL_CLOSE_CHOICES,
  type PollCloseChoice,
} from "./poll-draft";
import type { OutgoingGif } from "./types";
import { PLUS_MENU_RECONNECT } from "./plus-menu";

/**
 * One card waiting inside the composer's box until Send (#8187): a poll, task,
 * event or GIF the plus made, created only when Send goes, or an existing
 * task, event or document sent here from its own menu. One per message:
 * while one waits the plus adds nothing else, and the words go with it as
 * its note. Removing it leaves nothing behind.
 *
 * Its face is what the shells draw, on web and the phone alike: the card's
 * real face, not a one-line strip, so what will be posted is what waits.
 */
export type ComposerCardKind =
  "poll" | "task" | "event" | "gif" | "document" | "minutes";

/** What a waiting card shows. */
export type ComposerCardFace = {
  /** The type line: "Poll", "Poll · Pick any", "Event · Brotherhood", "Task". */
  type: string;
  /** The question, the name, the title; empty for a GIF. */
  title: string;
  /** Facts on one line: when, where, who, what it asks. */
  meta: string;
  /** An event's committee colour, on the card's edge. */
  colour?: string | null;
  /** A poll's options, each drawn with its mark. */
  options?: readonly string[];
  /** A poll that takes more than one pick draws square marks. */
  multiple?: boolean;
  /** A GIF's picture. */
  picture?: { url: string; width: number; height: number; title: string };
  /** A document's or minutes' mark, in place of a type colour. */
  mark?: "document" | "minutes";
};

/** How a waiting card goes out when Send is pressed. */
export type ComposerCardSend =
  | {
      via: "poll";
      message: { content: string; payload: PollPayload };
      /** Its close, counted from Send: `closes_at` is set as it posts. */
      closes?: PollCloseChoice;
    }
  | { via: "task"; input: TaskInput }
  | { via: "event"; input: EventInput }
  | { via: "gif"; gif: OutgoingGif }
  | { via: "shareTask"; taskId: string }
  | { via: "shareEvent"; eventId: string }
  | { via: "document"; documentId: string }
  | { via: "minutes"; meetingId: string };

export type ComposerCard = {
  kind: ComposerCardKind;
  /**
   * Made on Send, from the plus's form: its pencil reopens that form,
   * filled in. An existing thing sent from its own menu is opened instead.
   */
  made: boolean;
  /** The record a shared card sends; `null` for one made on Send. */
  recordId: string | null;
  face: ComposerCardFace;
  send: ComposerCardSend;
  /**
   * The form's own draft, for the pencil to open it again filled in. Only
   * a card made from the plus has one; the form that made it reads it.
   */
  draft?: unknown;
};

/** One key per waiting card: a new card, or an Update, is a new key. */
export function composerCardKey(card: ComposerCard): string {
  const { send } = card;
  switch (send.via) {
    case "poll":
      return `poll:${JSON.stringify([
        send.message.payload.question,
        send.message.payload.options.map((option) => option.label),
        send.message.payload.closes_at,
        send.message.payload.choice_mode ?? "single",
      ])}`;
    case "task":
      return `task:${send.input.title}:${send.input.assignee_id}`;
    case "event":
      return `event:${send.input.name}:${send.input.start_time}`;
    case "gif":
      return `gif:${send.gif.id}`;
    case "shareTask":
      return `shareTask:${send.taskId}`;
    case "shareEvent":
      return `shareEvent:${send.eventId}`;
    case "document":
      return `document:${send.documentId}`;
    case "minutes":
      return `minutes:${send.meetingId}`;
  }
}

/** The thing's name on the card's buttons: "poll", "GIF". */
export function composerCardThing(card: Pick<ComposerCard, "kind">): string {
  return COMPOSER_CARD_WORDS.thing[card.kind];
}

/** The pencil's words: "Edit poll", "Change GIF", or Open for a shared card. */
/**
 * The plus's Photo and GIF beside what waits in the box (#8187): one card a
 * message, never with photos, so each is greyed until the card is sent, with
 * why. Another GIF replaces a waiting GIF.
 */
export function plusMediaRows({
  model,
  cardWaiting,
  photoOff = null,
  gifOff = null,
}: {
  model: Pick<ComposerModel, "adds" | "addsCards" | "addsPhotos">;
  cardWaiting: Pick<ComposerCard, "kind"> | null;
  /** The app's own reason Photo can't be picked now, which comes first. */
  photoOff?: string | null;
  gifOff?: string | null;
}): Record<"photo" | "gif", { disabled: boolean; detail?: string }> {
  const sendFirst = cardWaiting
    ? COMPOSER_CARD_WORDS.sendFirst(composerCardThing(cardWaiting))
    : undefined;
  const gifAdds =
    model.addsCards || (model.adds && cardWaiting?.kind === "gif");
  return {
    photo: {
      disabled: photoOff !== null || !model.addsPhotos,
      detail: photoOff ?? sendFirst,
    },
    gif: {
      disabled: gifOff !== null || !gifAdds,
      detail: gifOff ?? (gifAdds ? undefined : sendFirst),
    },
  };
}

export function composerCardEditLabel(
  card: Pick<ComposerCard, "kind" | "made">,
): string {
  if (card.kind === "gif") return COMPOSER_CARD_WORDS.changeGif;
  const thing = composerCardThing(card);
  return card.made
    ? COMPOSER_CARD_WORDS.edit(thing)
    : COMPOSER_CARD_WORDS.open(thing);
}

/** A poll the New poll form built, waiting to be posted. */
export function pollComposerCard(
  message: { content: string; payload: PollPayload },
  now: Date,
  /** The form's close choice: the card then closes that long after Send. */
  closes?: PollCloseChoice,
): ComposerCard {
  const { payload } = message;
  const choice = closes
    ? POLL_CLOSE_CHOICES.find((each) => each.id === closes)
    : undefined;
  return {
    kind: "poll",
    made: true,
    recordId: null,
    face: {
      type: pollCardType(payload, now.getTime()),
      title: payload.question,
      options: payload.options.map((option) => option.label),
      multiple: payload.choice_mode === "multi",
      meta: choice
        ? choice.minutes === null
          ? CHAT_CARD_WORDS.noEndDate
          : COMPOSER_CARD_WORDS.closesIn(choice.label)
        : payload.closes_at
          ? (formatEndsLabel("Closes", payload.closes_at, now) ??
            CHAT_CARD_WORDS.noEndDate)
          : CHAT_CARD_WORDS.noEndDate,
    },
    send: closes ? { via: "poll", message, closes } : { via: "poll", message },
  };
}

/** A task the New task form built, waiting to be given. */
export function taskComposerCard(
  input: TaskInput,
  shown: {
    /** "For Devin Okafor", from `CHAT_CARD_WORDS.assignedTo`. */
    who: string;
    /** The due line as the task's status words it, or `null`. */
    due: string | null;
  },
): ComposerCard {
  return {
    kind: "task",
    made: true,
    recordId: null,
    face: {
      type: CHAT_CARD_WORDS.task,
      title: input.title,
      meta: cardFacts(
        shown.who,
        taskCardFacts({
          due: shown.due,
          proofKind: input.proof_kind ?? null,
          points: input.point_reward ?? 0,
        }),
      ),
    },
    send: { via: "task", input },
  };
}

/** An event the New event form built, waiting to be put on the calendar. */
export function eventComposerCard(
  input: EventInput,
  shown: {
    /** "Event · Brotherhood" (`eventCardType`). */
    type: string;
    /** When, where and points, as the event's card says them. */
    facts: string;
    colour: string | null;
  },
): ComposerCard {
  return {
    kind: "event",
    made: true,
    recordId: null,
    face: {
      type: shown.type,
      title: input.name,
      meta: shown.facts,
      colour: shown.colour,
    },
    send: { via: "event", input },
  };
}

/** A GIF picked from the plus, waiting like a photo. */
export function gifComposerCard(gif: OutgoingGif): ComposerCard {
  return {
    kind: "gif",
    made: true,
    recordId: null,
    face: {
      type: "",
      title: "",
      meta: "",
      picture: {
        url: gif.url,
        width: gif.width,
        height: gif.height,
        title: gif.title,
      },
    },
    send: { via: "gif", gif },
  };
}

/**
 * How big a waiting GIF is drawn: the whole picture at its own shape, as big
 * as the height and width allow, so nothing is cut and no blank is left
 * beside it. Only a sliver (past the least on one side) is cut to fit, never
 * squeezed. The sizes are the composer anatomy's.
 */
export function waitingGifSize(
  picture: { width: number; height: number },
  fit: { height: number; width: number; least: number },
): { width: number; height: number } {
  // A provider that sent no size: square.
  const sized = picture.width > 0 && picture.height > 0;
  const width = sized ? picture.width : 1;
  const height = sized ? picture.height : 1;
  const scale = Math.min(fit.height / height, fit.width / width);
  const side = (length: number) =>
    Math.max(fit.least, Math.round(length * scale));
  return { width: side(width), height: side(height) };
}

/** An existing task, sent here from its own menu. */
export function sharedTaskComposerCard(
  taskId: string,
  face: Omit<ComposerCardFace, "type">,
): ComposerCard {
  return {
    kind: "task",
    made: false,
    recordId: taskId,
    face: { ...face, type: CHAT_CARD_WORDS.task },
    send: { via: "shareTask", taskId },
  };
}

/** An existing event, sent here from its own menu. */
export function sharedEventComposerCard(
  eventId: string,
  face: ComposerCardFace,
): ComposerCard {
  return {
    kind: "event",
    made: false,
    recordId: eventId,
    face,
    send: { via: "shareEvent", eventId },
  };
}

/** Posted minutes, as Send in chat on their own page finds them. */
export interface SharedMinutesRecord {
  id: string;
  event_name: string;
  event_start_time: string;
  /** What they hold; `null` where the reader was given no content. */
  content?: {
    decisions: readonly unknown[];
    action_items: readonly unknown[];
  } | null;
}

/**
 * Posted minutes, sent here from their own page (#7285, #8187): the
 * meeting's name, then its day and what the minutes hold ("Sunday,
 * December 13 · 6 decisions · 4 tasks"). The card the channel gets is the
 * server's, named by the meeting and its day, never the minutes' words.
 */
export function minutesComposerCard(
  minutes: SharedMinutesRecord,
  timeZone?: string,
): ComposerCard {
  const decisions = minutes.content?.decisions.length ?? 0;
  const tasks = minutes.content?.action_items.length ?? 0;
  return {
    kind: "minutes",
    made: false,
    recordId: minutes.id,
    face: {
      type: COMPOSER_CARD_WORDS.minutes,
      title: minutes.event_name,
      meta: cardFacts(
        minutesCardDay(minutes.event_start_time, timeZone),
        decisions > 0 ? MINUTES_CARD_WORDS.decisions(decisions) : null,
        tasks > 0 ? MINUTES_CARD_WORDS.tasks(tasks) : null,
      ),
      mark: "minutes",
    },
    send: { via: "minutes", meetingId: minutes.id },
  };
}

/** A document, sent here from its own menu. Access is never widened. */
export function documentComposerCard(
  documentId: string,
  shown: { name: string; meta: string },
): ComposerCard {
  return {
    kind: "document",
    made: false,
    recordId: documentId,
    face: {
      type: COMPOSER_CARD_WORDS.document,
      title: shown.name,
      meta: shown.meta,
      mark: "document",
    },
    send: { via: "document", documentId },
  };
}

/**
 * A poll's message with the member's words as its note (#8187): the note
 * goes in `content`, said by `content_is_label: false`, and the question
 * stays in the payload. With no note the poll is posted as it always was.
 */
export function pollMessageWithNote(
  message: { content: string; payload: PollPayload },
  note: string,
): { content: string; payload: PollPayload } {
  const words = note.trim();
  if (!words) return message;
  return {
    content: words,
    payload: { ...message.payload, content_is_label: false } as PollPayload,
  };
}

/*
  A card pops, rings and (on the phone) taps once, as it lands in the box
  from its form or a pick: not again when the conversation opens on it
  later, or when a reply staged over it goes. Held by the card itself, which
  the kept-draft store keeps as one object until Update or a new card.
*/
const landedCards = new WeakSet<ComposerCard>();

/** Whether this card already landed, so it shows without its arrival. */
export function composerCardLanded(card: ComposerCard): boolean {
  return landedCards.has(card);
}

/** Marks the card as landed once its arrival has started. */
export function markComposerCardLanded(card: ComposerCard): void {
  landedCards.add(card);
}

/**
 * Why Send waits offline while this card waits (#8187): a poll or a GIF
 * queues in the outbox like any message; a task, an event or a shared card
 * is a write with no outbox, so it waits for the connection.
 */
export function composerCardOfflineHold(card: ComposerCard): string | null {
  return card.send.via === "poll" || card.send.via === "gif"
    ? null
    : PLUS_MENU_RECONNECT;
}

/**
 * Why a card's Send failed (#8187), from the error the host's send threw:
 * its message is the reason, its `cause` the API's answer
 * ({@link composerCardSendError}).
 */
export function composerCardFailure(error: unknown): ActionFailure {
  const reason =
    error instanceof Error ? error.message.trim().replace(/\.$/, "") : "";
  // An error with no answer in it (the network dropped) is its own cause.
  const cause =
    error instanceof Error && "cause" in error ? error.cause : error;
  return {
    line: reason
      ? `${COMPOSER_CARD_WORDS.couldntSend}. ${reason}.`
      : COMPOSER_CARD_WORDS.couldntSend,
    retry: canSendAgain(cause),
  };
}

/**
 * The error a host's card send throws for a failed answer, carrying the
 * API's answer as its `cause` so {@link composerCardFailure} can tell a
 * refusal from a send worth trying again.
 */
export function composerCardSendError(answer: {
  error?: string;
  cause?: unknown;
}): Error {
  return new Error(answer.error ?? "", { cause: answer.cause });
}

/** What a send through the outbox answers, read as a dispatch's answer. */
type Answer =
  | DispatchResult
  | { ok: true; warning?: string }
  | {
      ok: false;
      error: string;
      cause?: unknown;
    };

/**
 * Sends a waiting card with the member's words (#8187): made on Send for a
 * poll, task, event or GIF; posted as a card for what already exists. One
 * write per kind, through the same writes the plus and the share routes
 * use. Never rejects: read the answer as `createFormOutcome` reads a form's.
 */
export async function sendComposerCard(
  ctx: ChatActionContext,
  channelId: string,
  card: ComposerCard,
  note: CardNote | null,
  gifSend: (gif: OutgoingGif, caption: string) => Promise<unknown>,
): Promise<Answer> {
  const words = note?.content.trim() ? note : undefined;
  const { send } = card;
  switch (send.via) {
    case "poll": {
      const message = pollMessageWithNote(send.message, words?.content ?? "");
      // A poll that waited closes as long after Send as the member picked.
      const closesAt = send.closes
        ? closesAtFor(send.closes, new Date())
        : undefined;
      return postPoll(
        ctx,
        channelId,
        closesAt === undefined
          ? message
          : {
              ...message,
              payload: {
                ...message.payload,
                closes_at: closesAt ? closesAt.toISOString() : null,
              },
            },
        words?.mentionPicks,
      );
    }
    case "task":
      return postTask(ctx, channelId, send.input, words);
    case "event":
      return postEvent(ctx, channelId, send.input, words);
    case "gif":
      try {
        await gifSend(send.gif, words?.content ?? "");
        return { ok: true };
      } catch (cause) {
        return {
          ok: false,
          error: cause instanceof Error ? cause.message : "",
          cause,
        };
      }
    case "shareTask":
      return shareTask(ctx, channelId, send.taskId, words);
    case "shareEvent":
      return shareEvent(ctx, channelId, send.eventId, words);
    case "document":
      return sendDocument(ctx, channelId, send.documentId, words);
    case "minutes":
      return sendMinutes(ctx, channelId, send.meetingId, words);
  }
}
