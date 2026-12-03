import type { ChatDensity } from "@repo/chat-core/density";

/**
 * The thread's message-row measures that other rows copy (`components.md` §11
 * § Density and § Row anatomy), in one place so a row drawn beside messages
 * (a skeleton, a blocked tombstone, an Ask turn) can't drift from them. A
 * skeleton or tombstone that is only "close enough" moves the first real row
 * by the difference when it swaps.
 */

/**
 * The author name in a cozy or Bubbles author line: the body size at 700, a
 * step above the `label` role it took until #6642, so a sender reads first.
 */
export const AUTHOR_NAME_TYPE = "text-body font-bold";

/**
 * Compact's name, which leads the body's first line: one step above the body
 * (the `title` size) at 700 (#6642).
 */
export const COMPACT_AUTHOR_NAME_TYPE = "text-title font-bold";

/**
 * The space above a row that starts a run, per density: cozy 20, compact 8,
 * Bubbles 16 (#6642 gave each 4 more so a sender's block reads apart). A
 * follow-on row sits 2 below in every density.
 */
export const RUN_START_PT: Record<ChatDensity, string> = {
  cozy: "pt-5",
  compact: "pt-2",
  bubbles: "pt-4",
};

/**
 * The same space as `MessageItem` sets it: through `--row-pt`, which its
 * action bar also centres on.
 */
export const RUN_START_ROW_PT: Record<ChatDensity, string> = {
  cozy: "[--row-pt:1.25rem]",
  compact: "[--row-pt:0.5rem]",
  bubbles: "[--row-pt:1rem]",
};
