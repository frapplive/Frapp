import { composerAnatomy } from "@repo/theme/tokens";

export type SendButtonProps = {
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** Left out, it can be pressed. */
  ready?: boolean;
  /** Why it can't send, or null where it can or its reason is plain. */
  why?: string | null;
  /** `save` is for words sent before, and `stop` ends what the last one started. */
  glyph?: "send" | "save" | "stop";
};

/** The symbol it draws. Stop's is a square, a shape of its own. */
export const sendSymbol = (glyph: NonNullable<SendButtonProps["glyph"]>) =>
  glyph === "stop" ? null : composerAnatomy.glyph[glyph];
