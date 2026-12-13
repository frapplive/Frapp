import { ASK_COPY, ASK_POST_COPY, COMPOSER_WORDS } from "@repo/validation";
import type { ComposerTarget } from "./composer-target";

/**
 * The composer's rules, once, for web and the phone (#7626, step 1 of the
 * shared composer). Each app's `chat/composer.tsx` is a shell: it keeps its
 * own state (the field, the menus, what is on its way), hands that here,
 * and draws what comes back. It computes none of this itself: which parts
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
  /** Photos and files waiting above the field (all of them, not just ready ones). */
  files: number;
  /** Whether one of those is still going up. */
  uploading: boolean;
  /**
   * What waits above the field: a reply, an edit, a forward, minutes, or a
   * Frapp Intelligence answer to post here (#7370).
   */
  target: ComposerTarget["kind"] | null;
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
   * What this composer sent is on its way: a forward (or minutes), whose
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
  /** A send the outbox refused, in plain words (the phone's channel). */
  error: string | null;
  /** Files dragged over the conversation (web). */
  dragging: boolean;
  /**
   * What the plus could add, before the model decides whether it may: a
   * photo picker, a GIF picker that can open now, and how many form rows
   * (Poll, Event, Task) the shared `plusCreateRows` gave.
   */
  adds: { photos: boolean; gif: boolean; forms: number };
  /** The field has focus: the member is writing (#7627). */
  focused: boolean;
  /** The field's words run past one line. */
  multiline: boolean;
  /**
   * Whether this shell draws two rows while typing (#7627, Paul's shape C,
   * 2026-12-10): the phone's does; web's stays one row and grows.
   */
  stacks: boolean;
  /**
   * What this shell could put in the box beside Send, before the model
   * decides whether it may: the mic (the phone, where it has a
   * recogniser, #7628) and the camera (the phone, where the plus takes
   * photos, #6503). Web offers neither.
   */
  offers: { mic: boolean; camera: boolean };
  /** Dictation: off, listening to the member, or with Frapp to be tidied. */
  dictation: "idle" | "listening" | "tidying";
  /** Characters the field has left for dictated words. */
  roomLeft: number;
  /**
   * A dictation notice (why a try ended short) or the Original chip waits
   * over the box (the phone's).
   */
  dictated: boolean;
};

/**
 * The parts drawn around the box, top to bottom, and the box itself. The
 * `@` and `+` list floats over the box and is not one of them.
 */
export type ComposerPart =
  "drop" | "error" | "staged" | "target" | "status" | "dictated" | "box";

/**
 * The parts inside the box, start to end. Web adds its emoji button before
 * Send. While dictation listens the box is `cancel`, `heard` (the words and
 * the voice as they come) and `done`; while it is tidied, `heard` and a
 * waiting Send.
 */
export type ComposerBoxPart =
  "plus" | "field" | "camera" | "mic" | "send" | "cancel" | "heard" | "done";

/**
 * The box's shape (#7627): one row (plus, field, the rest, Send), or two
 * while the member writes, the words on top and the tools under them.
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
  /** Photos, GIFs and forms join a new message or a reply, never an edit, forward or minutes. */
  wordsOnly: boolean;
  /** The field takes no words: the box is busy, or a forward is out. */
  fieldLocked: boolean;
  /** Whether the plus may add anything now. */
  adds: boolean;
  /** The plus: a menu, the GIF picker itself (a thread's reply), or none. */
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
  shape: ComposerShape;
  /**
   * The box's parts start to end. Stacked, the field comes first (the words
   * row) and the rest follow as `rows.tools`.
   */
  box: readonly ComposerBoxPart[];
  /** Stacked: the words row and the tool row under it; a row: `null`. */
  rows: {
    words: readonly ComposerBoxPart[];
    tools: readonly ComposerBoxPart[];
  } | null;
};

export function composerModel(input: ComposerInput): ComposerModel {
  const editing = input.target === "edit";
  const carrying =
    input.target === "forward" ||
    input.target === "minutes" ||
    input.target === "ask";
  const wordsOnly = editing || carrying;
  const files = wordsOnly ? 0 : input.files;
  const uploading = !wordsOnly && input.uploading;
  // A forward, minutes or an answer go with or without a note.
  const empty = !carrying && input.text.trim().length === 0 && files === 0;
  const dictating = input.dictation !== "idle";
  const stopped =
    Boolean(input.hold) ||
    input.busy ||
    input.sending !== null ||
    !input.canSend ||
    dictating;
  const ready = !stopped && !input.needs && !empty && !uploading;
  const why =
    input.hold ??
    input.needs ??
    (empty
      ? COMPOSER_WORDS.nothingToSend
      : uploading
        ? COMPOSER_WORDS.stillUploading
        : null);
  const press: SendPress = ready
    ? "send"
    : stopped
      ? "wait"
      : input.needs
        ? "needs"
        : "say";

  const adds =
    input.canSend && !input.hold && !input.busy && !wordsOnly && !dictating;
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
  if (input.dragging && adds && input.adds.photos) parts.push("drop");
  if (input.error) parts.push("error");
  if (files > 0) parts.push("staged");
  if (input.target) parts.push("target");
  if (status.length > 0) parts.push("status");
  if (input.dictated && !dictating) parts.push("dictated");
  parts.push("box");

  const fieldLocked =
    input.busy || input.sending === "forward" || input.sending === "post";
  // The mic adds to what is written (an edit too, as today's app), never
  // to the note carried with a forward, minutes or an answer being posted,
  // and only while the field has room.
  const mic =
    input.offers.mic &&
    input.canSend &&
    !carrying &&
    !fieldLocked &&
    input.sending === null &&
    input.roomLeft > 0;
  // The camera sits beside the mic only while nothing is written (#6464),
  // and only where the plus could add a photo.
  const camera =
    input.offers.camera &&
    adds &&
    input.adds.photos &&
    input.text.trim().length === 0;
  const plusPart: ComposerBoxPart[] = plus ? ["plus"] : [];
  const tools: ComposerBoxPart[] = [
    ...(camera ? (["camera"] as const) : []),
    ...(mic ? (["mic"] as const) : []),
    "send",
  ];
  // Two rows while the member writes, or once there is more than one line,
  // a reply, edit, forward or minutes over the field, or staged photos; one
  // row at rest. A line of status or a dictation notice doesn't stack it. Focus, not the
  // keyboard: a hardware keyboard never raises the soft one.
  const stacked =
    input.stacks &&
    !dictating &&
    (input.focused || input.multiline || input.target !== null || files > 0);
  const box: ComposerBoxPart[] =
    input.dictation === "listening"
      ? ["cancel", "heard", "done"]
      : input.dictation === "tidying"
        ? ["heard", "send"]
        : stacked
          ? ["field", ...plusPart, ...tools]
          : [...plusPart, "field", ...tools];

  return {
    wordsOnly,
    fieldLocked,
    adds,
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
    shape: stacked ? "stacked" : "row",
    box,
    rows: stacked
      ? { words: ["field"], tools: box.filter((part) => part !== "field") }
      : null,
  };
}

/** A shell's input with everything at rest: an empty field, nothing waiting. */
export const COMPOSER_AT_REST: ComposerInput = {
  text: "",
  files: 0,
  uploading: false,
  target: null,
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
  error: null,
  dragging: false,
  adds: { photos: false, gif: false, forms: 0 },
  focused: false,
  multiline: false,
  stacks: false,
  offers: { mic: false, camera: false },
  dictation: "idle",
  roomLeft: 1,
  dictated: false,
};
