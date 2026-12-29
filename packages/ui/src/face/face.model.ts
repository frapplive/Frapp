import { faceInitials } from "@repo/validation";
import type { ReactNode } from "react";
import type { MarkedChapter } from "../chapter-mark/chapter-mark.model";
import type { SymbolName } from "../symbol/symbol.model";

/**
 * How big a face is: `tiny` in a reply's quote, too small for letters; `strip`
 * in a row of people over their names; `card` at the head of a name card.
 */
export type FaceSize =
  "tiny" | "small" | "base" | "medium" | "large" | "strip" | "card";

/**
 * A circle is a person; a rounded square is a thing or a place (a file, a
 * channel, a chapter); a notice is a thing drawn round, for a notification no
 * person is behind or a school's address. The shape is how a row says which it is before it is read.
 */
type FaceShape = "person" | "thing" | "notice";

export type FaceProps<Photo = string> = {
  /** Whose face, or what: read out, and the source of the initials. */
  name: string | null | undefined;
  src?: Photo | null;
  /**
   * The fill, and the letters' or the symbol's color, with no photo: what
   * `useMemberDisplayNames().avatarTintFor(userId)` answers for a person.
   */
  tint?: { fill: string; text: string } | null;
  shape?: FaceShape;
  size?: FaceSize;
  /**
   * The word for a person who is not around ("Idle", from `awayWordFor`); none
   * means they are. It joins the name a screen reader hears.
   */
  away?: string | null;
  /**
   * A thing's symbol, for one with no picture; or a person's, in their tint,
   * where their name isn't said.
   */
  symbol?: SymbolName;
  /** The symbol's own color (a role's), over the tint's. */
  symbolTint?: string | null;
  /**
   * The mark or symbol of a notification's kind, on the lower right. The row
   * says the kind in words, so this says nothing to a screen reader.
   */
  badge?: ReactNode;
  /**
   * The chapter or council of someone at another one, its letters where a
   * badge would be. The row names it in words, so this says nothing either.
   */
  chapter?: MarkedChapter | null;
  /** Frapp's own mark, a thing with a gold edge over its picture. */
  gold?: boolean;
  /** What a face with a badge or a chapter stands on, where that is no page. */
  on?: "float";
};

/** What a face shows where its photo isn't, and how each part is picked. */
export const faceDrawn = ({
  name,
  tint,
  shape = "person",
  size = "base",
  away,
  symbol,
  symbolTint,
}: FaceProps<unknown>) =>
  ({
    picks: {
      size,
      shape: shape === "thing" ? shape : undefined,
      // Away fades the fill and the photo, never the letters: a face faded
      // whole took them under 3.5:1.
      now: away ? "away" : "here",
    } as const,
    /** Over the look's own neutral fill and ink. */
    fill: tint?.fill,
    ink: (symbol ? symbolTint : null) ?? tint?.text,
    // A notice is all symbol, so its own is drawn larger from the start.
    symbolSize:
      size === "tiny" ||
      size === "small" ||
      (size === "base" && shape !== "notice")
        ? "small"
        : "regular",
    letters: symbol || size === "tiny" ? "" : faceInitials(name),
  }) as const;
