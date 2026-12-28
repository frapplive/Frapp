import type { SymbolName } from "../symbol/symbol.model";

export type RecordPillProps = {
  /** What it is, on web: a run of words on the phone holds no symbol. */
  symbol: SymbolName;
  /** Its name, or "an event" to someone who can't open it. */
  title: string;
  /** Its day, who has it, "Done": each after a dot. */
  facts?: readonly { says: string; late?: boolean }[];
  /** Done, or not one the reader can open. */
  quiet?: boolean;
};

const NBSP = "\u00a0";
const whole = (words: string) => words.replace(/ /g, NBSP);
/** Held together, and to the words before it, so no line starts on the dot. */
export const factSaid = (says: string) => `${NBSP}· ${whole(says)}`;
/** "an event" never splits across lines; the name of one they can open may. */
export const titleSaid = (title: string, opens: boolean) =>
  opens ? title : whole(title);
