import { color } from "@repo/theme/phone";

/**
 * What the phone draws straight on the wash at the top of a screen, in one
 * plain module so the components that draw it and `contrast-pairs.ts`, which
 * measures it, read the same values (#6679).
 */

/**
 * How much of the ground is over the wash at its very top, before the fade
 * takes it the rest of the way down. A floor, so quiet text drawn straight
 * on the wash (a header's chevron, a section's title) clears 4.5:1 even
 * where the colour is strongest: without it `textMuted` measures 4.43:1 at
 * the top, and 2% is the smallest floor that holds 4.5 (4.51:1) over the
 * blobs the phone draws (#6679). `contrast-pairs.ts` measures the wash with
 * this.
 */
const WASH_FADE_FLOOR = 0.02;

/**
 * How far down the wash holds before it starts to fade, as a fraction of its
 * height: the same 10% web's mask and the reference boards hold. Web has no
 * floor, because no web text sits straight on the wash (its sidebar is
 * glass); the phone's header and section titles do.
 */
const WASH_FADE_HOLD = 0.1;

/**
 * The ground's fade over the wash, top to bottom: the stops `Wash` draws and
 * `contrast-pairs.ts` measures, so the two can't drift apart.
 */
export const WASH_FADE_STOPS = [
  { offset: 0, opacity: WASH_FADE_FLOOR },
  { offset: WASH_FADE_HOLD, opacity: WASH_FADE_FLOOR },
  { offset: 1, opacity: 1 },
] as const;

/**
 * A section header's words. It sits straight on the wash, so its count is
 * muted, not faint: `textFaint` measured under 4.5:1 there (#6679).
 * `contrast-pairs.ts` measures these.
 */
export const SECTION_HEADER_INK = {
  title: color.textMuted,
  count: color.textMuted,
} as const;

/**
 * What a search field on the wash stands on (`onWash`), under its light.
 * `contrast-pairs.ts` measures its placeholder on this.
 */
export const SEARCH_FLOOR_ON_WASH = color.pane;

/**
 * A conversation's quiet words (#6909): a message's time and "edited" or
 * "pinned" mark, a deleted message's words, the day line, the timeline's
 * "couldn't load older" and held-back count, a thread's reply count, a
 * photo offer's pending action, a file chip's size and who is typing. They
 * sit straight on the wash (the conversation and its threads draw `<Wash />`
 * under the timeline), so they are muted, not faint: `textFaint` measured
 * under 4.5:1 there.
 * `contrast-pairs.ts` measures this, and its spec fails a file listed in
 * `CONVERSATION_ON_WASH_FILES` that names `color.textFaint` again.
 */
export const CONVERSATION_QUIET_INK = color.textMuted;

/**
 * The files whose words are drawn straight on a conversation's wash, from
 * `apps/mobile/frapp`. A file whose words all sit on a solid surface of their
 * own (a card, a sheet) isn't here.
 */
export const CONVERSATION_ON_WASH_FILES = [
  "chat/message-row.tsx",
  "chat/row-author.tsx",
  "chat/row-bubbles.tsx",
  "chat/row-lines.tsx",
  "chat/row-marks.tsx",
  "chat/row-quiet.tsx",
  "chat/row-reactions.tsx",
  "chat/row-styles.ts",
  "chat/row-under.tsx",
  "chat/row-words.tsx",
  "chat/timeline.tsx",
  "chat/thread-screen.tsx",
  "chat/album-offer.tsx",
  // Who is typing, under the last message, on no backing since 2026-12-18.
  "chat/typing-row.tsx",
  // A file chip's 5% fill is no solid surface: its size line is on the wash.
  "chat/message-files.tsx",
] as const;

/**
 * The quiet words in the bar where a page is for writing (#8087): its
 * placeholder ("Message #general"), and dictation's "Listening" and the words
 * it is still tidying. The bar floats on glass over the conversation (#7834), where `textFaint` measured 3.48:1 on
 * blurred glass over mid-grey content, so they are muted, not faint (WCAG
 * 1.4.3 exempts no placeholder). `contrast-pairs.ts` measures this, and its
 * spec fails a file listed in `ON_GLASS_FILES` that names `color.textFaint`.
 */
export const DROP_QUIET_INK = color.textMuted;

/**
 * A quiet mark on the bar's glass that is not words: dictation's
 * silence bars. WCAG 1.4.11 asks 3:1 of a mark, and faint measures 3.48:1 on
 * blurred glass over mid-grey content, so it stays faint.
 */
export const DROP_QUIET_MARK = color.textFaint;

/**
 * The files whose words are drawn on a floating bar's glass over content,
 * from `apps/mobile/frapp`, and so never faint.
 */
export const ON_GLASS_FILES = [
  "chat/composer-box.tsx",
  "chat/composer-strips.tsx",
  "chat/mention-list.tsx",
  "chat/scheduled.tsx",
  "ui/dictation.tsx",
  "ui/drop-foot.tsx",
  "ui/drop-words.tsx",
  "ui/top-name.tsx",
] as const;
