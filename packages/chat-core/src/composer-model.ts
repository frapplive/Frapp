import {
  ASK_COPY,
  ASK_POST_COPY,
  COMPOSER_CARD_WORDS,
  COMPOSER_WORDS,
} from "@repo/validation";
import { composerCardThing, type ComposerCard } from "./composer-card";
import type { ComposerTarget } from "./composer-target";
import { failedUploadsLine } from "./failed-uploads-notice";

/**
 * The composer's rules, once, for web and the phone (#7626, step 1 of the
 * shared composer). Each app's `chat/composer.tsx` is a shell: it takes the
 * field and what is on its way from `@repo/hooks/use-composer`, keeps its own
 * menus, hands all of that here, and draws what comes back. It computes none of this itself: which parts
 * show and in what order, whether Send is ready, what a press on a grey
 * Send does, its glyph, and what the plus is. How each part is drawn (its
 * sizes, colours and glyphs) is `composerAnatomy` in `@repo/theme/tokens`.
 *
 * Pure: no React, no DOM, no React Native. `composer-states.ts` is the list
 * of states both shells are tested against, so a shell that drifts from
 * this fails its app's required test job.
 */

/** What a shell knows this render. */
export type ComposerInput = {
  /** What the field holds: the draft, or the message being edited. */
  text: string;
  /** Photos and files waiting in the box (all of them, not just ready ones). */
  files: number;
  /** Whether one of those is still going up. */
  uploading: boolean;
  /** A pick is under way: what it brings isn't in the box yet, so Send waits. */
  coming: boolean;
  /**
   * A message sent from here leaves with its files still going up, and goes
   * once they are in (#9543): a conversation's, not a thread reply's. Send
   * waits for neither an upload nor one that failed, which goes up again.
   */
  sendsAhead: boolean;
  /**
   * The ones of those that didn't upload (#8179) and wait in the box to be
   * tried again; one that was refused has left it (#8544).
   */
  failed: readonly { photo: boolean }[];
  /**
   * What waits: a reply, an edit or a forward above the field, a Frapp
   * Intelligence answer to post here (#7370), or a card in the box (#8187).
   */
  target: ComposerTarget["kind"] | null;
  /**
   * The waiting card's form is open again to change it (#8187): Send waits
   * until Update or the form's close, so a half-made change never goes.
   */
  cardEditing: boolean;
  /** Why nothing can be sent right now (a thread's reply offline). */
  hold: string | null;
  /** What a send still needs that the member can give (someone to send it to). */
  needs: string | null;
  /** Whether `needs` was pressed for, so it is said until it is met. */
  needsSaid: boolean;
  /** False until chat is ready on this device (the phone's viewer resolving). */
  canSend: boolean;
  /** The send is on its way and the box waits for it, dimmed in place. */
  busy: boolean;
  /**
   * What this composer sent is on its way: a forward, whose
   * note the field holds until the answer; a Frapp Intelligence answer
   * being posted (`post`, #7370), the same; or an edit. A forward's and a
   * post's lock the field.
   */
  sending: "forward" | "edit" | "post" | null;
  /**
   * The words name `@Frapp` and Send will ask Frapp Intelligence, for this
   * member alone, instead of posting them (#4713, #7370): said over the box
   * and on Send before it happens.
   */
  asking: boolean;
  /**
   * An answer waiting to be posted here warns that not everyone here can
   * open what it drew on, so Send reads "Post anyway".
   */
  warned: boolean;
  /** Why the last press didn't go (a held slash command, a refused forward). */
  held: string | null;
  /**
   * What a press on a grey Send said (`send.why` at the time). Shown only
   * while it is still why Send is grey, so "Still uploading" goes when the
   * photo lands and "Nothing to send" when a photo is picked. The shell
   * forgets it once a send goes.
   */
  said: string | null;
  /** Files dragged over the conversation (web). */
  dragging: boolean;
  /**
   * What the plus could add, before the model decides whether it may: a
   * photo picker, a GIF picker that can open now, and how many forms (Poll,
   * Event, Find a time, Task) the shared `plusCreateRows` gave.
   */
  adds: { photos: boolean; gif: boolean; forms: number };
  /**
   * The member is writing (#7627): there are words in the field. Focus alone
   * isn't it, since a press on a tool takes the field's focus, and a box that
   * changed shape under the press would move the tool away from it.
   */
  focused: boolean;
  /**
   * The field's words run past one line. Only words count: an empty field
   * is one row whatever its placeholder does (a long channel's name wrapped
   * and held the phone's box in two rows at rest, Paul 2026-12-14).
   */
  multiline: boolean;
  /**
   * Whether this shell puts the tools under the words while someone writes.
   * Web's does while its box is narrower than `composerAnatomy.stackBelow`
   * (#8151). The phone's box is its bar, one row that grows with the words
   * (#9140); it had two rows from 2026-12-10 (#7627) until then.
   */
  stacks: boolean;
  /**
   * Whether an empty box is drawn without Send, which joins it with the first
   * word (the phone's, as Messages and WhatsApp do). Web's Send always shows.
   */
  restsWithoutSend: boolean;
  /**
   * Whether this shell has a mic to put in the box (the phone, where it has a
   * recogniser, #7628), before the model decides whether it may.
   */
  offers: { mic: boolean };
  /** Dictation: off, listening to the member, or with Frapp to be tidied. */
  dictation: "idle" | "listening" | "tidying";
  /** Characters the field has left for dictated words. */
  roomLeft: number;
  /** A dictation notice (why a try ended short) waits over the box (the phone's). */
  dictated: boolean;
};

/**
 * The parts drawn around the box, top to bottom, and the box itself. The
 * `@` and `+` list floats over the box and is not one of them.
 */
export type ComposerPart = "drop" | "status" | "dictated" | "box";

/**
 * The parts inside the box, start to end. Web adds its emoji button before
 * Send. While dictation listens the box is two rows, as Claude's phone app
 * draws it (Paul, 2026-12-14): `heard` (the words as they come) on top, and
 * under them `cancel`, `level` (the voice), `stop` (keep the words to fix)
 * and Send (stop and send them). While the words are tidied, `heard` over
 * `cancel` and Send.
 */
export type ComposerBoxPart =
  "plus" | "field" | "mic" | "send" | "cancel" | "heard" | "level" | "stop";

/**
 * The box's shape (#7627): one row (plus, field, the rest, Send), or two, the
 * words on top and the tools under them: a narrow web box while the member
 * writes, and the phone's while dictation listens.
 */
export type ComposerShape = "row" | "stacked";

/**
 * What a press on Send does: `send` sends (or saves, or forwards); `needs`
 * says what the send still needs until it is met; `say` says `send.why`
 * over the box (nothing written, a photo still going up); `wait` does
 * nothing, because the reason is already showing or something is on its way.
 */
export type SendPress = "send" | "needs" | "say" | "wait";

export type ComposerModel = {
  /** Photos, GIFs and forms join a new message or a reply, never an edit or a forward. */
  wordsOnly: boolean;
  /** The field takes no words: the box is busy, or a forward is out. */
  fieldLocked: boolean;
  /** Whether the plus may add anything now. */
  adds: boolean;
  /**
   * What the plus may still add (#8187): one card per message, so while a
   * card waits its rows are grey, and while photos wait the rows that make
   * a card (GIF, Poll, Event, Task) are. Photos never join a card.
   */
  addsPhotos: boolean;
  addsCards: boolean;
  /**
   * The plus: everything this surface adds (`menu`: web's menu; the phone's
   * photo library where the keyboard is, with its pills over the bar), the
   * GIF picker itself where a GIF is all it holds, or none.
   */
  plus: "menu" | "gif" | null;
  /** Nothing to send: no words and no files, and nothing carried. */
  empty: boolean;
  send: {
    state: "ready" | "off";
    /** Why it is grey, under the pointer and to a screen reader. */
    why: string | null;
    press: SendPress;
    glyph: "send" | "save";
    label: string;
  };
  /**
   * The lines over the box, each once: a hold, what a send needs, why a
   * press on a grey Send didn't go, and why the last send didn't (a refused
   * forward stays said while a hold comes and goes).
   */
  status: readonly string[];
  parts: readonly ComposerPart[];
  /**
   * The message being replied to, changed or forwarded, or the answer being
   * posted, sits inside the box, at its top (Paul, 2026-12-22, #8755), as
   * Telegram's and X's do: never a strip of its own over it. `composerQuote`
   * says what it reads.
   */
  quote: boolean;
  /**
   * The photos and files waiting for this send sit inside the box, in a
   * row over the words (Paul, 2026-12-17, after ChatGPT's, Gemini's and X's
   * composers): never a card of their own over it. Each is grey with a ring
   * that fills as it goes up, and Send stays grey until every one is in.
   */
  uploads: boolean;
  /**
   * A card waits inside the box over the words (#8187): a poll, task,
   * event or GIF made from the plus, or an item sent in chat. It goes
   * with whatever is written as its note, and Send is ready without one.
   */
  card: boolean;
  shape: ComposerShape;
  /**
   * The box's parts start to end. Stacked, the field (or, dictating, the
   * words heard) comes first as the words row and the rest follow as
   * `rows.tools`.
   */
  box: readonly ComposerBoxPart[];
  /** Stacked: the words row and the tool row under it; a row: `null`. */
  rows: {
    words: readonly ComposerBoxPart[];
    tools: readonly ComposerBoxPart[];
  } | null;
};

/**
 * Where dictation starts from on Frapp Intelligence's field on the phone: the
 * mic in the well, which gives way to Send once there are words, and then a
 * row of its plus. A chat's box keeps its mic beside Send (#9544).
 */
export function dictationPlace(words: string): "well" | "plus" {
  return words.trim().length > 0 ? "plus" : "well";
}

export function composerModel(input: ComposerInput): ComposerModel {
  const editing = input.target === "edit";
  const card = input.target === "card";
  const carrying = input.target === "forward" || input.target === "ask" || card;
  // A card takes words as its note but keeps the plus, its rows grey.
  const wordsOnly = editing || (carrying && !card);
  const files = wordsOnly ? 0 : input.files;
  const uploading =
    !wordsOnly && (input.coming || (input.uploading && !input.sendsAhead));
  // Where Send waits for uploads, a photo that didn't upload holds it like one
  // still going up: a message never drops a picture the member can still see
  // in the box (#8179). The shell says so once in an error toast, and the tile
  // keeps its retry mark (#8544): nothing over the box.
  const failed = wordsOnly || input.sendsAhead ? [] : input.failed;
  const unfinished = uploading || failed.length > 0;
  // A forward, an answer or a card go with or without a note.
  const empty = !carrying && input.text.trim().length === 0 && files === 0;
  const dictating = input.dictation !== "idle";
  const blocked =
    Boolean(input.hold) ||
    (card && input.cardEditing) ||
    input.busy ||
    input.sending !== null ||
    !input.canSend;
  const stopped = blocked || dictating;
  // While dictation listens or tidies, Send is white: it stops listening
  // and sends the words once they land (Claude's phone app, Paul
  // 2026-12-14). The shell holds the press until then.
  const dictationSends = dictating && !blocked && !input.needs && !unfinished;
  const ready =
    dictationSends || (!stopped && !input.needs && !empty && !unfinished);
  const failedLine = failed.length > 0 ? failedUploadsLine(failed) : null;
  const why =
    input.hold ??
    (card && input.cardEditing ? COMPOSER_CARD_WORDS.stillEditing : null) ??
    input.needs ??
    (empty
      ? COMPOSER_WORDS.nothingToSend
      : (failedLine ?? (uploading ? COMPOSER_WORDS.stillUploading : null)));
  const press: SendPress = ready
    ? "send"
    : card && input.cardEditing
      ? "say"
      : stopped
        ? "wait"
        : input.needs
          ? "needs"
          : "say";

  const adds =
    input.canSend && !input.hold && !input.busy && !wordsOnly && !dictating;
  const addsPhotos = adds && !card;
  const addsCards = adds && !card && files === 0 && !input.coming;
  const plus: ComposerModel["plus"] = !adds
    ? null
    : input.adds.photos || input.adds.forms > 0
      ? "menu"
      : input.adds.gif
        ? "gif"
        : null;

  const status = [
    ...new Set(
      [
        input.hold,
        input.needs && input.needsSaid ? input.needs : null,
        input.said !== null && input.said === why ? input.said : null,
        input.held,
        input.asking && !carrying && !editing ? ASK_COPY.only_you_hint : null,
      ].filter((line): line is string => Boolean(line)),
    ),
  ];

  const parts: ComposerPart[] = [];
  if (input.dragging && addsPhotos && input.adds.photos) parts.push("drop");
  if (status.length > 0) parts.push("status");
  if (input.dictated && !dictating) parts.push("dictated");
  parts.push("box");

  const fieldLocked =
    input.busy || input.sending === "forward" || input.sending === "post";
  // It stays beside Send while there are words (#9544), and never adds to
  // the note carried with a forward or an answer being posted.
  const mic =
    input.offers.mic &&
    input.canSend &&
    (!carrying || card) &&
    !fieldLocked &&
    input.sending === null &&
    input.roomLeft > 0;
  const plusPart: ComposerBoxPart[] = plus ? ["plus"] : [];
  const tools: ComposerBoxPart[] = [
    ...(mic ? (["mic"] as const) : []),
    // A change emptied of its words keeps Save, grey, to say why.
    ...(input.restsWithoutSend && empty && !editing ? [] : (["send"] as const)),
  ];
  // Two rows while dictation listens, and in a box that stacks while the
  // member writes, once the words run past one line, or with a reply, edit or
  // forward over the field or photos waiting in the box. A line of status or a
  // dictation notice doesn't stack it, and neither does an empty field's
  // placeholder.
  const wrote = input.text.length > 0;
  const stacked =
    dictating ||
    (input.stacks &&
      (input.focused ||
        (input.multiline && wrote) ||
        input.target !== null ||
        files > 0));
  const dictationTools: ComposerBoxPart[] =
    input.dictation === "listening"
      ? ["cancel", "level", "stop", "send"]
      : ["cancel", "send"];
  const box: ComposerBoxPart[] = dictating
    ? ["heard", ...dictationTools]
    : stacked
      ? ["field", ...plusPart, ...tools]
      : [...plusPart, "field", ...tools];

  return {
    wordsOnly,
    fieldLocked,
    adds,
    addsPhotos,
    addsCards,
    plus,
    empty,
    send: {
      state: ready ? "ready" : "off",
      why,
      press,
      glyph: editing ? "save" : "send",
      label: editing
        ? COMPOSER_WORDS.saveEdit
        : input.target === "ask"
          ? input.warned
            ? ASK_POST_COPY.post_anyway
            : ASK_POST_COPY.post
          : input.asking && !carrying
            ? ASK_COPY.send_from_channel
            : COMPOSER_WORDS.send,
    },
    status,
    parts,
    quote: input.target !== null && !card,
    uploads: files > 0,
    card,
    shape: stacked ? "stacked" : "row",
    box,
    rows: stacked
      ? {
          words: box.slice(0, 1),
          tools: box.slice(1),
        }
      : null,
  };
}

/** A shell's input with everything at rest: an empty field, nothing waiting. */
export const COMPOSER_AT_REST: ComposerInput = {
  text: "",
  files: 0,
  uploading: false,
  coming: false,
  sendsAhead: false,
  failed: [],
  target: null,
  cardEditing: false,
  hold: null,
  needs: null,
  needsSaid: false,
  canSend: true,
  busy: false,
  sending: null,
  asking: false,
  warned: false,
  held: null,
  said: null,
  dragging: false,
  adds: { photos: false, gif: false, forms: 0 },
  focused: false,
  multiline: false,
  stacks: false,
  restsWithoutSend: false,
  offers: { mic: false },
  dictation: "idle",
  roomLeft: 1,
  dictated: false,
};

/**
 * Photo and GIF beside what waits in the box (#8187), as rows of web's plus
 * and as the chips on the phone's library: one card a message, never with
 * photos, so each is greyed until the card is sent, with why. Another GIF
 * replaces a waiting GIF.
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
