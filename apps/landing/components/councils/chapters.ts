/*
 * The council on the Councils page: 14 chapters, how many students picked each
 * one, and the initials of everybody who has joined it so far. Every chapter
 * and person is made up; before one is renamed, search that no fraternity or
 * sorority has the new name.
 */

export type Chapter = {
  name: string;
  /** What the app writes on it when it has no crest. */
  mark: string;
  interested: number;
  joined: readonly string[];
};

const chapter = (
  name: string,
  mark: string,
  interested: number,
  joined: string,
): Chapter => ({ name, mark, interested, joined: joined.split(" ") });

/** The most picked first. */
export const CHAPTERS: readonly Chapter[] = [
  chapter("Gamma Sigma Rho", "GS", 73, "RM DL KH LP DW KV BM GB TB TN EB"),
  chapter("Kappa Omega Rho", "KO", 70, "GT PS LL CL VW TA VB PN TE"),
  chapter("Lambda Mu", "LM", 60, "KD WT TP KT KM GK KP LH"),
  chapter("Beta Theta Omega", "BT", 56, "MC RP EN AL NT NW TK EK HL GM"),
  chapter("Delta Rho", "DR", 54, "GW JS VA MT ER LR DC VS HP"),
  chapter("Chi Lambda Phi", "CL", 53, "BV LN JW KE NE AT LA"),
  chapter("Mu Delta Chi", "MD", 50, "GH WA GL JN EV NP"),
  chapter("Rho Sigma", "RS", 47, "HN KR RR RL EM GP"),
  chapter("Tau Kappa Nu", "TK", 35, "WC DK GR LW NN"),
  chapter("Zeta Lambda", "ZL", 33, "TC SV KB LK"),
  chapter("Alpha Tau Rho", "AT", 31, "RS BL GN BE TM"),
  chapter("Epsilon Phi", "EP", 27, "WH VT RK"),
  chapter("Phi Rho Mu", "PR", 24, "KA WM EC"),
  chapter("Iota Beta", "IB", 19, "NK VV"),
];

/** Everybody on the council's list. */
export const SIGNED_UP = 214;
export const JOINED = CHAPTERS.reduce((all, c) => all + c.joined.length, 0);

/** The chapters with a table at the fair, and the cloth on it. */
export const CLOTHS = {
  "Kappa Omega Rho": { cloth: "#2f7f92", shade: "#1f5a69" },
  "Delta Rho": { cloth: "#b0522f", shade: "#7d3820" },
  "Gamma Sigma Rho": { cloth: "#6a56c0", shade: "#483a8b" },
  "Lambda Mu": { cloth: "#8f6b12", shade: "#684c08" },
  "Beta Theta Omega": { cloth: "#b0487a", shade: "#7c2f54" },
} as const;
export const COUNCIL_CLOTH = "#7362cc";
export type TentName = keyof typeof CLOTHS;
