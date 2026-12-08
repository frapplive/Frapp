/**
 * The kit charts' heights in pixels, whatever their width: they never scale
 * with their card (#7388). The style sheets say the same heights, since the
 * console's icon rule sizes every svg (base.css); src/chart-css.spec.ts holds
 * the two together.
 */
export const FUNNEL_HEIGHT = 200;
export const CHART_HEIGHT = 180;
