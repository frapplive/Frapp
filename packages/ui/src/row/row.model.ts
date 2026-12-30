/**
 * `large` (60) is the phone's own list row, a title over a line of facts.
 * `base` (52) and `compact` (44) are for a row that is only a title, and for a
 * long plain list.
 */
export type RowSize = "large" | "base" | "compact";
/** For a list that marks what is new: unread is bold, read is grey. */
export type RowEmphasis = "normal" | "unread" | "read";
/**
 * `bad` when its line says what went wrong. `warn` when it is one to notice in
 * a long list: late, or the row's standing.
 */
export type RowTone = "muted" | "warn" | "bad";

/** What a row says of itself, whichever app draws it. */
export type RowSaid = {
  size?: RowSize;
  emphasis?: RowEmphasis;
  /** It destroys something when opened: its title is red, and it sits last. */
  danger?: boolean;
  metaTone?: RowTone;
  /**
   * What the row's thing is set to, in a word at its far edge ("Fall 2026",
   * "3"), before the arrow of a row that opens: `null` when it isn't set, or
   * isn't known yet, and the arrow is there alone.
   */
  value?: string | null;
  /** This row's thing is the one that is open or picked. */
  current?: boolean;
  /**
   * The title and its line may each take two lines: a settings row whose title
   * is a sentence beside a number box (#7573), a row of the sign-ups card in
   * chat, whose referrer has to read whole (#5985), or a name whose end is
   * what tells it from the next row (Find your chapter's results, #8311).
   * `whole` lets both run on: what a setting is, and does, is never cut
   * (#9424).
   * Every other row keeps one line.
   */
  wrap?: boolean | "whole";
  /** What a screen reader hears in the title's place. */
  label?: string;
  /**
   * The name its presses are recorded under (#8313). A row's words are a
   * member's name, a title or a message, so they never are: a row is named by
   * this, or by its Settings entry, or it is recorded unnamed.
   */
  track?: string;
  /**
   * The Settings entry this row draws (`@repo/hooks/settings-search`, #7900):
   * `settings-drawn.spec.ts` holds every entry to one on its page.
   */
  setting?: string;
};

/** What a row wears, worked out once for both drawings. */
export function rowPicks({
  size = "base",
  emphasis = "normal",
  danger = false,
  metaTone = "muted",
}: Pick<RowSaid, "size" | "emphasis" | "danger" | "metaTone">) {
  return {
    row: { size: size === "base" ? undefined : size },
    title: {
      emphasis: emphasis === "normal" ? undefined : emphasis,
      danger: danger ? "title" : undefined,
    },
    meta: { tone: metaTone === "muted" ? undefined : metaTone },
  } as const;
}
