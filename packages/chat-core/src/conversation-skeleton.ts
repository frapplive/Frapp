/**
 * The message shapes a conversation's loading skeleton draws on both apps,
 * newest last: the name line's width and one or two lines of words, as a run
 * of messages starts (#7421). More than any screen shows, so the message area
 * is full at every height, and a short conversation, which starts at the top
 * (#9180), lands where rows were already drawn; the oldest are clipped at the
 * top, where a long conversation's would be. Widths are the skeleton bars' named widths.
 */
type SkeletonBarWidth = "short" | "medium" | "long" | "full";

export interface SkeletonMessageShape {
  name: SkeletonBarWidth;
  words: readonly [SkeletonBarWidth, ...SkeletonBarWidth[]];
}

const SHAPES: readonly SkeletonMessageShape[] = [
  { name: "short", words: ["long", "medium"] },
  { name: "medium", words: ["full"] },
  { name: "short", words: ["medium"] },
  { name: "medium", words: ["long", "short"] },
  { name: "short", words: ["long"] },
  { name: "medium", words: ["medium", "long"] },
  { name: "short", words: ["full", "medium"] },
  { name: "medium", words: ["short"] },
  { name: "short", words: ["long", "medium"] },
  { name: "medium", words: ["medium"] },
  { name: "short", words: ["full"] },
  { name: "medium", words: ["long", "short"] },
];

/** One pass is about 770 px on web; three fill a 4K window. */
const TALL = [...SHAPES, ...SHAPES, ...SHAPES];
/** Compact's are one line each, so it takes twice as many. */
const SHORT = [...TALL, ...TALL];

export const conversationShapes = (
  compact: boolean,
): readonly SkeletonMessageShape[] => (compact ? SHORT : TALL);
