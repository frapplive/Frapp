import {
  COMPOSER_AT_REST,
  type ComposerBoxPart,
  type ComposerInput,
  type ComposerPart,
  type SendPress,
} from "./composer-model";
import type { ComposerTarget } from "./composer-target";

/**
 * The composer's state contract (#7626, layer 1 of the drift check; Paul
 * picked "Block the merge", 2026-12-10). One list of states, each with what
 * any composer must draw in it. `composer-model.spec.ts` checks the model
 * against it, and each app's composer spec (web's
 * `apps/web/frapp/chat/composer-files.spec.tsx`, the phone's
 * `apps/mobile/frapp/chat/composer.spec.tsx`) draws its own shell in every
 * state and checks the same parts, order, Send state, press
 * and glyph, read from here. They run in the required test jobs, so a shell
 * that drifts from the other can't merge.
 *
 * The expectations are written out, not computed by the model, so the
 * model can't drift either. Every state offers the plus a photo picker and
 * a GIF picker; a shell gives its own composer whatever that takes.
 */
export type ComposerState = {
  name: string;
  /** What differs from `COMPOSER_AT_REST`. */
  input: ComposerInput;
  expect: {
    parts: readonly ComposerPart[];
    box: readonly ComposerBoxPart[];
    send: "ready" | "off";
    press: SendPress;
    glyph: "send" | "save";
  };
};

const OFFERS = { photos: true, gif: true, forms: 0 } as const;

/** The words a state types, holds or needs: no member's name. */
export const COMPOSER_STATE_WORDS = {
  typed: "Rides at six?",
  edited: "Rides at seven?",
  replyName: "Alex",
  forwardName: "Sam",
  forwardLine: "The house meeting moved to Sunday.",
  minutesName: "Chapter meeting",
  hold: "You're offline. This reply sends when you're back.",
  needs: "Add someone to send this to.",
} as const;

const W = COMPOSER_STATE_WORDS;

/**
 * What waits above the field in a state, built once for both apps' specs.
 * An edit opens on words other than the state's, so its Send is a real
 * save, not an unchanged one that only closes.
 */
export function composerStateTarget(
  kind: ComposerInput["target"],
): ComposerTarget | null {
  switch (kind) {
    case "edit":
      return { kind: "edit", messageId: "m1", text: W.typed };
    case "forward":
      return {
        kind: "forward",
        messageId: "m2",
        name: W.forwardName,
        text: W.forwardLine,
      };
    case "reply":
      return {
        kind: "reply",
        messageId: "m3",
        name: W.replyName,
        text: W.forwardLine,
      };
    case "minutes":
      return {
        kind: "minutes",
        meetingId: "e1",
        name: W.minutesName,
        text: W.forwardLine,
      };
    case null:
      return null;
  }
}

/**
 * Which handler a ready Send calls in a state: Save for an edit, Forward
 * (or Send to a channel) for what is carried, Send otherwise.
 */
export function composerStateSends(
  kind: ComposerInput["target"],
): "save" | "forward" | "minutes" | "send" {
  return kind === "edit"
    ? "save"
    : kind === "forward"
      ? "forward"
      : kind === "minutes"
        ? "minutes"
        : "send";
}

function state(
  name: string,
  input: Partial<ComposerInput>,
  expect: ComposerState["expect"],
): ComposerState {
  return {
    name,
    input: { ...COMPOSER_AT_REST, adds: OFFERS, ...input },
    expect,
  };
}

export const COMPOSER_STATES: readonly ComposerState[] = [
  state(
    "empty",
    {},
    {
      parts: ["box"],
      box: ["plus", "field", "send"],
      send: "off",
      press: "say",
      glyph: "send",
    },
  ),
  state(
    "typed",
    { text: W.typed },
    {
      parts: ["box"],
      box: ["plus", "field", "send"],
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "photo uploading",
    { text: W.typed, files: 1, uploading: true },
    {
      parts: ["staged", "box"],
      box: ["plus", "field", "send"],
      send: "off",
      press: "say",
      glyph: "send",
    },
  ),
  state(
    "editing",
    { text: W.edited, target: "edit" },
    {
      parts: ["target", "box"],
      box: ["field", "send"],
      send: "ready",
      press: "send",
      glyph: "save",
    },
  ),
  state(
    "forward waiting",
    { target: "forward" },
    {
      parts: ["target", "box"],
      box: ["field", "send"],
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "hold",
    { text: W.typed, hold: W.hold },
    {
      parts: ["status", "box"],
      box: ["field", "send"],
      send: "off",
      press: "wait",
      glyph: "send",
    },
  ),
  state(
    "needs a recipient",
    { text: W.typed, needs: W.needs },
    {
      parts: ["box"],
      box: ["plus", "field", "send"],
      send: "off",
      press: "needs",
      glyph: "send",
    },
  ),
];
