/**
 * The kit charts' heights in pixels, whatever their width: they never scale
 * with their card (#7388). The style sheets say the same heights, since the
 * console's icon rule sizes every svg (base.css); src/chart-css.spec.ts holds
 * the two together.
 */
export const FUNNEL_HEIGHT = 200;
export const CHART_HEIGHT = 180;

/** Horizontal bars (bars.tsx): one row a bar, this many pixels apart, and the most rows drawn. */
export const BAR_ROW = 30;
export const BARS_SHOWN = 12;
/** Room over the rows for the goal's words, and under them: together one row, so n bars are (n + 1) rows high. */
export const BARS_EDGE = { top: 22, bottom: 8 };
/** The bars' height for n bars; kit.css says the same for each n (`.bars>svg.rN`). */
export const barsHeight = (n: number) => BARS_EDGE.top + n * BAR_ROW + BARS_EDGE.bottom;
