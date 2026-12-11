import { COMPOSER_WORDS } from "@repo/validation";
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
  /** What waits above the field: a reply, an edit, a forward or minutes. */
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
   * note the field holds until the answer, or an edit.
   */
  sending: "forward" | "edit" | null;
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
};

/**
 * The parts drawn around the box, top to bottom, and the box itself. The
 * `@` and `+` list floats over the box and is not one of them.
 */
export type ComposerPart =
  "drop" | "error" | "staged" | "target" | "status" | "box";

/** The parts inside the box, start to end. Web adds its emoji button before Send. */
export type ComposerBoxPart = "plus" | "field" | "send";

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
  box: readonly ComposerBoxPart[];
};

export function composerModel(input: ComposerInput): ComposerModel {
  const editing = input.target === "edit";
  const carrying = input.target === "forward" || input.target === "minutes";
  const wordsOnly = editing || carrying;
  const files = wordsOnly ? 0 : input.files;
  const uploading = !wordsOnly && input.uploading;
  // A forward, or minutes, go with or without a note.
  const empty = !carrying && input.text.trim().length === 0 && files === 0;
  const stopped =
    Boolean(input.hold) ||
    input.busy ||
    input.sending !== null ||
    !input.canSend;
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

  const adds = input.canSend && !input.hold && !input.busy && !wordsOnly;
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
      ].filter((line): line is string => Boolean(line)),
    ),
  ];

  const parts: ComposerPart[] = [];
  if (input.dragging && adds && input.adds.photos) parts.push("drop");
  if (input.error) parts.push("error");
  if (files > 0) parts.push("staged");
  if (input.target) parts.push("target");
  if (status.length > 0) parts.push("status");
  parts.push("box");

  return {
    wordsOnly,
    fieldLocked: input.busy || input.sending === "forward",
    adds,
    plus,
    empty,
    send: {
      state: ready ? "ready" : "off",
      why,
      press,
      glyph: editing ? "save" : "send",
      label: editing ? COMPOSER_WORDS.saveEdit : COMPOSER_WORDS.send,
    },
    status,
    parts,
    box: plus ? ["plus", "field", "send"] : ["field", "send"],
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
  held: null,
  said: null,
  error: null,
  dragging: false,
  adds: { photos: false, gif: false, forms: 0 },
};
