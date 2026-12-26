import type { ReactNode } from "react";
import { dotOf } from "@repo/theme/paper";

export type NameCardTone = "ok" | "warn" | "bad" | "faint";

/** How someone is: "Online", "At practice till 6", "Timed out, 42 minutes left". */
export type NameCardStatus = {
  word: string;
  tone: NameCardTone;
  /** After the word: a chevron on a status that opens something. */
  mark?: ReactNode;
};

export type NameCardRole = {
  id: string;
  name: string;
  /** The role's own color; a role without one has a plain dot. */
  color: string | null;
};

/** Wraps a part in whatever a press on it does. */
export type Around = (drawn: ReactNode) => ReactNode;

export type NameCardProps = {
  /** Their face, with its own press where it has one. */
  face: ReactNode;
  name: string;
  /** What they study or go by, and when they graduate: "Economics, 2028". */
  line?: string | null;
  status?: NameCardStatus | null;
  bio?: string | null;
  roles?: readonly NameCardRole[];
  /** A last chip that isn't a role: "2 more", "Add role". */
  more?: string | null;
  /** What can be done about them, at the card's top corner. */
  menu?: ReactNode;
  /** What a press on a part does, which is the caller's. */
  around?: {
    status?: Around;
    /** Every chip together. */
    roles?: Around;
    /** The last chip alone. */
    more?: Around;
  };
};

/** A role's dot on paper; `undefined` leaves the look's own. */
export const roleDot = (color: string | null) =>
  color ? { backgroundColor: dotOf(color) } : undefined;

/** A part as it is, for one a press does nothing on. */
export const asDrawn: Around = (drawn) => drawn;
