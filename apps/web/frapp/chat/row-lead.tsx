import type { RowKit } from "./row-kit";

/**
 * How a message's row leads in each density, and the measures its layouts
 * share: Cozy's face, Compact's time in a gutter, Bubbles' face beside a
 * stack.
 */

export type Lead = "cozy" | "compact" | "bubbles";

/**
 * How a row leads: Cozy's face, Compact's time in its gutter, or Bubbles' face
 * beside a stack's last bubble. A row with no density set draws Cozy.
 */
export function leadOf(kit: RowKit): Lead {
  return kit.density ?? "cozy";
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

/** The lead's room on a row that draws none: a tombstone, an audit line. */
export function LeadSpace({ lead }: { lead: Lead }) {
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
