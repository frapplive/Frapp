import {
  COMPOSER_AT_REST,
  type ComposerBoxPart,
  type ComposerInput,
  type ComposerPart,
  type ComposerShape,
  type SendPress,
} from "./composer-model";
import type { ComposerCard } from "./composer-card";
import type { ComposerTarget } from "./composer-target";
import { buildPollMessage } from "./polls";

/**
 * The composer's states (#7626). One list, each with what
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
 *
 * The two shells differ where Paul asked them to: the phone's box is its bar
 * (#9140), with a mic, and Send beside it once something is written (#9544);
 * web's has Send always and no mic, and puts its tools under the words only
 * where it is too narrow for one row (#8151; its own spec draws that). So the box is written out per surface, and `inputFor` adds what a
 * surface offers to a state's input. A state only one surface can reach (the
 * phone dictating) names it in `only`.
 */
export type ComposerSurface = "web" | "phone";

/**
 * The parts each surface's spec measures, and the size each is: web's
 * by its key in `composerAnatomy`, the phone's by its key in the theme's
 * `size`, because its box is its bar (#9140). Send is one part for both
 * (`send-button` in `@repo/ui`), measured in its own spec.
 */
export const COMPOSER_SIZED_PARTS = {
  web: { plus: "control", box: "height" },
  phone: { plus: "control", box: "barControl" },
} as const;

/**
 * What each surface's shell hands the model, whatever the state. Web's is a
 * box with room for one row.
 */
export const COMPOSER_SURFACES: Record<
  ComposerSurface,
  Pick<ComposerInput, "stacks" | "restsWithoutSend" | "offers">
> = {
  web: { stacks: false, restsWithoutSend: false, offers: { mic: false } },
  phone: { stacks: false, restsWithoutSend: true, offers: { mic: true } },
};

export type ComposerState = {
  name: string;
  /** What differs from `COMPOSER_AT_REST`, but for what the surface offers. */
  input: ComposerInput;
  /** The one surface that can reach this state, if only one can. */
  only?: ComposerSurface;
  expect: {
    parts: readonly ComposerPart[];
    /** What is replied to, changed, forwarded or posted sits at the box's top. */
    quote?: true;
    /** The photos waiting sit in a row at the top of the box. */
    uploads?: true;
    /** A card waits inside the box, over the words. */
    card?: true;
    /** The box's parts start to end on each surface. */
    box: Record<ComposerSurface, readonly ComposerBoxPart[]>;
    /** Two rows only while the phone listens; web's, with room, is one. */
    shape: ComposerShape;
    send: "ready" | "off";
    press: SendPress;
    glyph: "send" | "save";
  };
};

/** A state's input as `surface`'s shell would hand it to the model. */
export function inputFor(
  s: ComposerState,
  surface: ComposerSurface,
): ComposerInput {
  return { ...s.input, ...COMPOSER_SURFACES[surface] };
}

/** The states `surface`'s shell can be drawn in. */
export function statesFor(surface: ComposerSurface): readonly ComposerState[] {
  return COMPOSER_STATES.filter((s) => !s.only || s.only === surface);
}

const OFFERS = { photos: true, gif: true, forms: 0 } as const;

/** The words a state types, holds or needs: no member's name. */
export const COMPOSER_STATE_WORDS = {
  typed: "Rides at six?",
  /** Two lines, for the field that has grown past one. */
  long: "Rides at six?\nMeet at the front steps.",
  edited: "Rides at seven?",
  replyName: "Alex",
  forwardName: "Sam",
  forwardLine: "The house meeting moved to Sunday.",
  askQuestion: "When is formal?",
  hold: "You're offline. This reply sends when you're back.",
  needs: "Recipient needed",
  cardType: "Poll",
  cardOptions: ["Friday", "Saturday"],
  cardMeta: "Closes Friday at 5 PM",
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
    case "ask":
      return {
        kind: "ask",
        turnId: "t1",
        question: W.askQuestion,
        text: W.forwardLine,
      };
    case "card":
      return { kind: "card", card: composerStateCard() };
    case null:
      return null;
  }
}

/**
 * The card a "card" state holds: a poll made from the plus menu, waiting
 * in the box until Send. Built literally so both shells draw the same face.
 */
function composerStateCard(): ComposerCard {
  let id = 0;
  const message = buildPollMessage(
    { question: W.askQuestion, options: [...W.cardOptions], closesAt: null },
    () => `o${++id}`,
  );
  return {
    kind: "poll",
    made: true,
    recordId: null,
    face: {
      type: W.cardType,
      title: W.askQuestion,
      options: [...W.cardOptions],
      multiple: false,
      meta: W.cardMeta,
    },
    send: { via: "poll", message },
  };
}

/**
 * Which handler a ready Send calls in a state: Save for an edit, Forward
 * for what is carried, Send otherwise.
 */
export function composerStateSends(
  kind: ComposerInput["target"],
): "save" | "forward" | "post" | "card" | "send" {
  return kind === "edit"
    ? "save"
    : kind === "forward"
      ? "forward"
      : kind === "ask"
        ? "post"
        : kind === "card"
          ? "card"
          : "send";
}

function state(
  name: string,
  input: Partial<ComposerInput>,
  expect: ComposerState["expect"],
  only?: ComposerSurface,
): ComposerState {
  return {
    name,
    input: { ...COMPOSER_AT_REST, adds: OFFERS, roomLeft: 100, ...input },
    ...(only ? { only } : {}),
    expect,
  };
}

const COMPOSER_STATES: readonly ComposerState[] = [
  state(
    "at rest",
    {},
    {
      parts: ["box"],
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic"],
      },
      shape: "row",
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
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "focused",
    { text: W.typed, focused: true },
    {
      parts: ["box"],
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "more than one line",
    { text: W.long, multiline: true },
    {
      parts: ["box"],
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "photo uploading",
    { text: W.typed, files: 1, uploading: true },
    {
      parts: ["box"],
      uploads: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "off",
      press: "say",
      glyph: "send",
    },
  ),
  state(
    "photo uploading, in a conversation that sends ahead",
    { text: W.typed, files: 1, uploading: true, sendsAhead: true },
    {
      parts: ["box"],
      uploads: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  // A photo that didn't upload stays, with its retry mark, to try again;
  // the error toast says so, so nothing shows over the box (#8544).
  state(
    "photo failed",
    { text: W.typed, files: 1, failed: [{ photo: true }] },
    {
      parts: ["box"],
      uploads: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "off",
      press: "say",
      glyph: "send",
    },
  ),
  state(
    "replying",
    { text: W.typed, target: "reply" },
    {
      parts: ["box"],
      quote: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "replying with a photo",
    { text: W.typed, target: "reply", files: 1, uploading: true },
    {
      parts: ["box"],
      quote: true,
      uploads: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "off",
      press: "say",
      glyph: "send",
    },
  ),
  state(
    "editing",
    { text: W.edited, target: "edit" },
    {
      parts: ["box"],
      quote: true,
      box: { web: ["field", "send"], phone: ["field", "mic", "send"] },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "save",
    },
  ),
  state(
    "forward waiting",
    { target: "forward" },
    {
      parts: ["box"],
      quote: true,
      box: { web: ["field", "send"], phone: ["field", "send"] },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "answer waiting to post",
    { target: "ask" },
    {
      parts: ["box"],
      quote: true,
      box: { web: ["field", "send"], phone: ["field", "send"] },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "card waiting",
    { target: "card" },
    {
      parts: ["box"],
      card: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  state(
    "card waiting with a note",
    { target: "card", text: W.typed },
    {
      parts: ["box"],
      card: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "ready",
      press: "send",
      glyph: "send",
    },
  ),
  // Its form is open again beside the conversation to change it: Send
  // waits for Update. The phone's form is a screen pushed over the
  // conversation, so its composer is never seen in this state.
  state(
    "card being edited",
    { target: "card", text: W.typed, cardEditing: true },
    {
      parts: ["box"],
      card: true,
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "off",
      press: "say",
      glyph: "send",
    },
    "web",
  ),
  state(
    "hold",
    { text: W.typed, hold: W.hold },
    {
      parts: ["status", "box"],
      box: { web: ["field", "send"], phone: ["field", "mic", "send"] },
      shape: "row",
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
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic", "send"],
      },
      shape: "row",
      send: "off",
      press: "needs",
      glyph: "send",
    },
  ),
  state(
    "at rest, a long channel name",
    { multiline: true },
    {
      parts: ["box"],
      box: {
        web: ["plus", "field", "send"],
        phone: ["plus", "field", "mic"],
      },
      shape: "row",
      send: "off",
      press: "say",
      glyph: "send",
    },
  ),
  state(
    "listening",
    { text: W.typed, focused: true, dictation: "listening" },
    {
      parts: ["box"],
      box: { web: [], phone: ["heard", "cancel", "level", "stop", "send"] },
      shape: "stacked",
      send: "ready",
      press: "send",
      glyph: "send",
    },
    "phone",
  ),
  state(
    "tidying what was heard",
    { text: W.typed, focused: true, dictation: "tidying" },
    {
      parts: ["box"],
      box: { web: [], phone: ["heard", "cancel", "send"] },
      shape: "stacked",
      send: "ready",
      press: "send",
      glyph: "send",
    },
    "phone",
  ),
];
