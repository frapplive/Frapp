const ACROSS = 20;
const LINE = 2;
const r = (ACROSS - LINE) / 2;
const around = 2 * Math.PI * r;

/** A whole ring, and the third of it that turns. */
export const SPINNER = {
  view: `0 0 ${ACROSS} ${ACROSS}`,
  circle: {
    cx: ACROSS / 2,
    cy: ACROSS / 2,
    r,
    strokeWidth: LINE,
    fill: "none",
  },
  turning: {
    strokeLinecap: "round",
    strokeDasharray: `${around / 3} ${around}`,
  },
} as const;
