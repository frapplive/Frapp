import type { ReactNode } from "react";
import type { Around } from "../look/slot";

/** One thing that happened. */
type Happened = {
  id: string;
  /** What kind of thing it was: a call, a move. */
  symbol: ReactNode;
  /** "Devin met them in person". */
  title: string;
  /** When, and what was said of it: "Tuesday · Free most evenings". */
  line?: string | null;
  /** A lock, or who it was, at its far end. */
  end?: ReactNode;
  /** What a press on it does, where it opens something. */
  around?: Around;
};

export type HistoryProps = { items: readonly Happened[] };

/** The last has nothing under it to be kept apart from. */
export const placeOf = (at: number, items: HistoryProps["items"]) =>
  at === items.length - 1 ? "last" : undefined;
