import type { SymbolName } from "../symbol/symbol.model";

/**
 * The quiet worded action a heading, a sheet or an empty line carries: a link
 * in the chapter's color, which is what the color is for.
 */
export type LinkButtonProps = {
  label: string;
  /** Before the words: the way back out of a page. */
  symbol?: SymbolName;
  /** The type role of the line it sits in. */
  size?: "label" | "meta";
  /**
   * `quiet`: the lesser way beside a main button, in grey. `words`: in the ink
   * of a page's own words, for one that stands among them.
   */
  tone?: "quiet" | "words";
  /** It stands where nothing else says it is a press: a card, a sentence. */
  underlined?: boolean;
  /** It goes to a page of its own: quiet, with a row's arrow. */
  opens?: boolean;
  /**
   * There is nothing for it to do right now ("Mark all read" with nothing
   * unread): it stays where it is, greyed, and a press does nothing.
   */
  disabled?: boolean;
  /** What it does is on its way: greyed until it is done. */
  pending?: boolean;
  /**
   * Why it can't be done yet: greyed, and a press says the reason instead of
   * acting. `null` once it is met, so it keeps its place and its focus.
   */
  unmet?: string | null;
  /**
   * The name its presses are recorded under (#8313), when its words are built
   * at runtime and could carry a member's name or a title.
   */
  track?: string;
};

/** What a link wears, worked out once for both drawings. */
export function linkPicks({
  tone,
  opens,
  underlined,
  disabled,
  pending,
  unmet,
}: Partial<LinkButtonProps>) {
  const off = Boolean(disabled || pending || unmet);
  // None is the chapter's color.
  const ink = off ? "off" : opens ? "quiet" : tone;
  const hover = underlined ? "under" : ink === "quiet" ? "quiet" : "line";
  return {
    off,
    rest: { ink, line: underlined ? "under" : undefined },
    /** What it wears while it is used. */
    live: off ? {} : ({ hover, press: "down" } as const),
  } as const;
}
