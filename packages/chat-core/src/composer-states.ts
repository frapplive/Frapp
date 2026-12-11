import {
  COMPOSER_AT_REST,
  type ComposerBoxPart,
  type ComposerInput,
  type ComposerPart,
  type SendPress,
} from "./composer-model";

/**
 * The composer's state contract (#7626, layer 1 of the drift check; Paul
 * picked "Block the merge", 2026-12-10). One list of states, each with what
 * any composer must draw in it. `composer-model.spec.ts` checks the model
 * against it, and each app's `chat/composer-states.spec.tsx` draws its own
 * shell in every state and checks the same parts, order, Send state, press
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
  hold: "You're offline. This reply sends when you're back.",
  needs: "Add someone to send this to.",
} as const;

const W = COMPOSER_STATE_WORDS;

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
