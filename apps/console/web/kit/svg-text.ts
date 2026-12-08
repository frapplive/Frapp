/** A line of a chart's tooltip, in pixels. */
export const TIP_LINE = 16;
/** A tooltip's 12px text: about this many pixels a letter. SVG text cannot be measured before it is drawn, so widths are estimated. */
const TIP_EM = 6.8;

/** The words, cut with "…" when they would run past `room` pixels at `em` pixels a letter. */
export function fit(words: string, room: number, em = TIP_EM): string {
  const letters = Math.max(1, Math.floor(room / em));
  return words.length <= letters ? words : `${words.slice(0, Math.max(1, letters - 1)).trimEnd()}…`;
}

/** A tooltip line: its words, then its number, which a cut never takes ("Ended without a pull r… 12"). */
export function fitCount(words: string, count: number | string, room: number): string {
  const tail = ` ${count}`;
  return `${fit(words, room - tail.length * TIP_EM)}${tail}`;
}

/** A tooltip's width: its longest line plus padding, at least 120px and never wider than the drawing. */
export function tipWidth(lines: readonly string[], drawing: number): number {
  const longest = Math.max(0, ...lines.map((line) => line.length));
  return Math.min(Math.max(120, Math.ceil(longest * TIP_EM) + 20), Math.max(120, drawing - 8));
}
