/**
 * Where a screen's content is scrolled: its offset, the visible height and
 * the full content height. Kept apart from `floating-chrome` so the new tree
 * can name it without reaching legacy components through that module.
 */
export type ScreenScroll = { y: number; viewport: number; content: number };
