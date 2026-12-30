import type { ComposerHold } from "@repo/chat-core/composer-hold";
import type { SymbolName } from "../symbol/symbol.model";

/**
 * A place nobody writes in (`line`), or one held for this member for a while
 * (`hold`): timed out, muted there, or stopped from writing to other chapters.
 */
export type HeldLineProps = { line: string } | { hold: ComposerHold };

export type HeldLineDrawn = {
  why: "closed" | "held";
  symbol: SymbolName;
  words: string;
  /** How long is left of it. */
  left: string | null;
  /** What it says whole, where that is more than its words. */
  label: string | undefined;
};

export const heldLineDrawn = (props: HeldLineProps): HeldLineDrawn =>
  "hold" in props
    ? {
        why: "held",
        symbol: props.hold.kind === "mute" ? "mute" : "time",
        words: props.hold.title,
        left: props.hold.detail || null,
        label: props.hold.label,
      }
    : {
        why: "closed",
        symbol: "lock",
        words: props.line,
        left: null,
        label: undefined,
      };
