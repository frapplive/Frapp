/*
 * What people wear on the feature pages: the same wherever they turn up.
 */

import { YOU } from "./people";

/** Their shirts, for whoever isn't in their usual one (`tintFor`). */
export const SHIRTS: Record<string, string> = {
  BP: "#c0603f",
  CH: "#2f8ba0",
  DO: "#4f6fc0",
  FN: "#c0603f",
  HG: "#4f6fc0",
  JE: "#c99a2e",
  JP: "#b0487a",
  KT: "#7362cc",
  LA: "#b0487a",
  NL: "#7362cc",
  OB: "#4f9f6c",
  PR: "#b84d80",
  QT: "#c0603f",
  RS: "#2f8ba0",
  SW: "#b84d80",
  TV: "#c0603f",
  WC: "#b0487a",
  XC: "#c99a2e",
  ZR: "#6a56c0",
};

const TROUSERS: Record<string, string> = {
  AB: "#33405c",
  AC: "#2c3a55",
  BP: "#2c3a55",
  CH: "#3d2b4d",
  HG: "#2c3a55",
  LA: "#3a3148",
  NL: "#2c3a55",
  OB: "#3a3148",
  SW: "#3d2b4d",
  TV: "#3d2b4d",
  [YOU]: "#3d2b4d",
};

export const trousersOf = (who: string) => TROUSERS[who] ?? "#3d3556";
