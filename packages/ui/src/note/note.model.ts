import type { ReactNode } from "react";

export type NoteProps = {
  /** Who wrote it. */
  face: ReactNode;
  name: string;
  /** "Yesterday", and whether it was changed since. */
  day: string;
  /** What they said. One being rewritten has its field here instead. */
  words: ReactNode;
  /** The words are a field: they are drawn as the caller drew them. */
  writing?: boolean;
  /** What can be done with it. */
  menu?: ReactNode;
};
