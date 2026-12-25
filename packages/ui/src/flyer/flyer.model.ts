import type { ReactNode } from "react";
import type { NoteLay } from "../note/note.model";

export type FlyerProps = {
  title: ReactNode;
  /** What it is worth, who may take it, and when it is wanted. */
  line?: string;
  /** The word on each tab, for someone who may take one: "Claim". */
  tab?: string;
  /** One can't be torn off right now. */
  held?: boolean;
  /** On its own across the page, or a square beside another. */
  size?: "square";
  lean?: NoteLay["lean"];
};

/** How many tabs there are room for. */
export const tabsOf = (size: FlyerProps["size"]) => (size === "square" ? 4 : 6);

/** The holes along the line the tabs tear from. */
export const HOLES = "5 4";
