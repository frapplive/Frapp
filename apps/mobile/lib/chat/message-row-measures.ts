import type { TextStyle } from "react-native";
import type { ChatDensity } from "@repo/chat-core/density";
import type { SignetTokens } from "@repo/theme/signet";
import { fontFamilyFor, typeRole } from "@/lib/theme";

/**
 * The thread's message-row measures that other rows copy (`components.md` §11
 * § Density and § Row anatomy), in one place so a row drawn beside messages
 * (a skeleton, a blocked tombstone, an Ask turn) can't drift from them. A
 * skeleton or tombstone that is only "close enough" moves the first real row
 * by the difference when it swaps.
 */

/** Web's `leading-5`: the author line's height, whatever the name's size. */
const AUTHOR_LINE_HEIGHT = 20;

/**
 * The author name in a cozy or Bubbles author line: the body size at 700, a
 * step above the `label` role it took until #6642, so a sender reads first.
 * Its line is web's 20, not the body's 25, so the line keeps the height the
 * name placeholder holds while the roster loads (#6127).
 */
export function authorNameType(tokens: SignetTokens): TextStyle {
  return {
    ...typeRole(tokens.typography.role.body),
    fontFamily: fontFamilyFor(700),
    lineHeight: AUTHOR_LINE_HEIGHT,
  };
}

/**
 * Compact's name, which leads the body's first line: one step above the body
 * (the `title` size) at 700 (#6642). It rides the body's 25pt line.
 */
export function compactAuthorNameType(tokens: SignetTokens): TextStyle {
  return {
    ...typeRole(tokens.typography.role.title),
    fontFamily: fontFamilyFor(700),
  };
}

/**
 * The space above a row that starts a run, per density: cozy 20, compact 8,
 * Bubbles 16 (#6642 gave each 4 more so a sender's block reads apart). A
 * follow-on row sits 2 below in every density.
 */
export function runStartGap(
  tokens: SignetTokens,
  density: ChatDensity,
): number {
  switch (density) {
    case "compact":
      return tokens.spacing.sm;
    case "bubbles":
      return tokens.spacing.lg;
    default:
      return tokens.spacing.lg + tokens.spacing.xs;
  }
}
