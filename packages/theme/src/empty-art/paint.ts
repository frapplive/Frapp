/**
 * The paints of the empty screens' pictures: Frapp's wash (plum, rust and
 * teal, `wash` in `tokens.ts`) from its darkest to its palest, the lit window's
 * warm light, and paper. The pictures mix nothing else, so 28 of them read as
 * one set. Only the drawings use these; a screen's own colours are `color`.
 */
export const paint = {
  /* The room: near blacks and greys, darkest first. */
  black: "#000000",
  ink: "#0b0a0d",
  pane: "#141317",
  held: "#2b2a31",
  steel: "#4a4853",
  steelL: "#5b5965",
  ash: "#7c7b80",
  chrome: "#8d8b97",
  chromeL: "#a3a1ac",
  pin: "#d6d5da",
  white: "#ffffff",

  /* The wash, dark (D) to pale (P). */
  night: "#241c3a",
  plumD: "#2a2148",
  wall: "#352b58",
  board: "#3a2a4a",
  plum: "#4b3b86",
  plumL: "#7563c4",
  plumP: "#b9a6ff",
  rustD: "#46261d",
  rust: "#8f4e3d",
  rustL: "#cc7c60",
  rustB: "#e0967a",
  coral: "#ff9c8c",
  rustP: "#f3b79b",
  tealD: "#143c44",
  teal: "#23636e",
  tealL: "#3f98a5",
  tealB: "#58b1bd",
  tealP: "#98d8dd",

  /* Frapp's gold (`color.houseGold`), brass, and lamplight. */
  gold: "#e7c86b",
  goldD: "#9a7a35",
  goldR: "#b98f3b",
  goldS: "#c49a42",
  goldM: "#d3ae52",
  goldL: "#f3da8d",
  note: "#ffe39a",
  lit: "#ffe2b4",
  litD: "#e8b56c",
  mullion: "#5a4326",

  /* Paper, card and cork. */
  paper: "#f1ebdf",
  paperM: "#e2d9ca",
  paperS: "#cfc5b6",
  paperD: "#a59b8d",
  cardL: "#e3b083",
  card: "#d29a6c",
  cork: "#c58a62",
  cardS: "#c58a5c",
  corkM: "#b57a52",
  corkS: "#a3683f",
  corkD: "#6d4022",
} as const;

export type Paint = (typeof paint)[keyof typeof paint];
