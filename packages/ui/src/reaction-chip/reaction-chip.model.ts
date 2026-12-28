import type { ReactNode } from "react";

export type ReactionRowProps = {
  /**
   * In the bubbles' layout, straight under the bubble: the chips ride its
   * lower corner on the speaker's side, over it by 8 (#8029).
   */
  overlap?: boolean;
  /** Under the viewer's own bubble: a wrapped line of chips sits right too. */
  own?: boolean;
  children: ReactNode;
};

export type ReactionChipProps = {
  /** An emoji, or the name of one that came over from another app. */
  emoji: string;
  count: number;
  /** The viewer's own is among them. */
  mine: boolean;
  /** What a screen reader hears: the emoji and how many. */
  label: string;
  /** A press adds the viewer's or takes it back. */
  enabled: boolean;
};

/** What a press on it draws: one's own keeps its color. */
export const chipLive = ({ mine, enabled }: ReactionChipProps) =>
  enabled && !mine ? ("fill" as const) : undefined;

/** Another app's own emoji comes over as its name, ":pepe_laugh:". */
export const hasPicture = (emoji: string) => !emoji.startsWith(":");
