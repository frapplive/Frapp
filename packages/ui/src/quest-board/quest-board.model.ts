import type { ReactNode } from "react";

export type QuestTilt = "left" | "right" | "slight";

/** Tilts in turn, so a row of notices never hangs all one way. */
export const QUEST_TILTS: readonly QuestTilt[] = ["left", "right", "slight"];
export const questTilt = (index: number): QuestTilt =>
  QUEST_TILTS[index % QUEST_TILTS.length]!;

/** Five characters or more ("10,000") are set smaller in the seal. */
export const questDigits = (points: string) =>
  points.length > 4 ? ("many" as const) : ("few" as const);

export type QuestBoardProps = {
  /** The board's sign, such as "Quest board". */
  title: string;
  /** The notices, or what stands in for them when there are none. */
  children: ReactNode;
};

export type QuestNoticeProps = {
  /** The word over it, such as "Wanted". */
  wanted: string;
  title: string;
  /** One quiet line of facts: "Up to 3 times · ends Friday". */
  facts?: string | null;
  /** "150": what the seal says. */
  points: string;
  /** Where the viewer's own claim stands, when they have one. */
  state?: string | null;
  /** Its place on the board, counted from 0, which sets how it hangs. */
  place: number;
  /** The whole of it for a screen reader. */
  spoken: string;
  /** What can be done with it: the screen's buttons. */
  children?: ReactNode;
};
