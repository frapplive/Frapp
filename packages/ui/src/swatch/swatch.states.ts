import type { SwatchProps } from "./swatch.model";

const DARK = "#6b1024";
const PALE = "#f7e7a1";

export const swatchStates: Record<string, SwatchProps> = {
  "in a grid": { hex: DARK, picked: false, as: "whole" },
  "in a grid, picked": { hex: DARK, picked: true, as: "whole" },
  "with a check to come": { hex: DARK, picked: false, as: "ticked" },
  "a dark one picked": { hex: DARK, picked: true, as: "ticked" },
  "a pale one picked": { hex: PALE, picked: true, as: "ticked" },
  "on its own page": { hex: PALE, picked: false, as: "ringed" },
  "on its own page, picked": { hex: PALE, picked: true, as: "ringed" },
};
