import {
  DEFAULT_CHAT_DENSITY,
  type ChatDensity,
} from "@repo/chat-core/density";
import type { RowKit } from "./row-kit";

/**
 * How a message's row leads in each density, and the measures its layouts
 * share: Cozy's face, Compact's time in a gutter, Bubbles' face beside a
 * stack.
 */

/**
 * How a row leads: Cozy's face, Compact's time in its gutter, or Bubbles' face
 * beside a stack's last bubble. A row with no density set draws the default, Cozy.
 */
export function leadOf(kit: RowKit): ChatDensity {
  return kit.density ?? DEFAULT_CHAT_DENSITY;
}

export const ROW_CLASS =
  "fr:group fr:relative fr:-mx-2.5 fr:flex fr:rounded-control fr:pr-2.5";
/** A row's left inset; a mention row's bar takes 2 of it (`MENTION_ROW_CLASS`). */
export const ROW_INSET_CLASS = "fr:pl-2.5";
/**
 * The space between the lead (a face, or Compact's time) and the words:
 * 14 in Cozy, 8 in Compact's.
 */
export const LEAD_GAP_CLASS = {
  cozy: "fr:gap-3.5",
  compact: "fr:gap-2",
  bubbles: "fr:gap-2.5",
} as const;
/**
 * The first row of a run: its space above and its padding, and its face's
 * drop. The conversation's loading skeleton draws its shapes with them, so
 * the rows land where the shapes were (`conversation-skeleton.tsx`).
 */
export const RUN_START_ROW_CLASS = "fr:mt-2 fr:gap-3.5 fr:py-1.5";
export const RUN_START_FACE_CLASS = "fr:mt-0.5";

/**
 * A row's space above and its padding where a run starts: a Compact run
 * starts closer to the row above than a Cozy one, and a Bubbles run 16 below
 * it, where the bubble is its own padding.
 */
export const RUN_START_CLASS = {
  cozy: RUN_START_ROW_CLASS,
  compact: "fr:mt-1 fr:py-0.5",
  bubbles: "fr:mt-4 fr:py-0",
} as const;
/** The same on a run's other rows: a stacked bubble sits 2 below the last. */
export const RUN_NEXT_CLASS = {
  cozy: "fr:py-0.5",
  compact: "fr:py-0.5",
  bubbles: "fr:mt-0.5 fr:py-0",
} as const;

/** The lead's room on a row that draws none: a tombstone, an audit line. */
export function LeadSpace({ lead }: { lead: ChatDensity }) {
  return (
    <span
      className={
        lead === "compact"
          ? "fr:w-14 fr:shrink-0"
          : "fr:w-face-large fr:shrink-0"
      }
    />
  );
}
