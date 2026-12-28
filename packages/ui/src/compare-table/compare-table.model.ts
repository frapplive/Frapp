import type { FaceProps } from "../face/face.model";

export type CompareMember = { id: string; name: string };

/** What one of the two has in a row. */
export type CompareCell = {
  /** `null` when it has none. */
  text: string | null;
  /** The member it names, for their face. */
  member?: CompareMember;
  /** False when merging takes the other one's instead. */
  kept: boolean;
  /** How many more there are than the one shown. */
  more?: number;
};

export type CompareTableProps = {
  /** The two people, and since when each is here. */
  heads: readonly { name: string; line: string }[];
  rows: readonly {
    key: string;
    label: string;
    cells: readonly CompareCell[];
  }[];
  words: {
    none: string;
    notKept: string;
    moreNotes: (more: number) => string;
  };
  /** A member's picture and color, which the caller reads. */
  faceOf: (member: CompareMember) => Pick<FaceProps, "name" | "src" | "tint">;
};

export const compareCellDrawn = ({ text, kept }: CompareCell) => ({
  /** There is something here that merging leaves out. */
  dropped: text !== null && !kept,
  value:
    text === null ? ("none" as const) : kept ? undefined : ("dropped" as const),
  /** Words may wrap after an @, so a narrow column never splits one. */
  pieces: (text ?? "")
    .split("@")
    .map((piece, at, all) => (at < all.length - 1 ? `${piece}@` : piece)),
});
