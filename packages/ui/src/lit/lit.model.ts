import { litParts } from "@repo/hooks/lit-words";
import type { TypeRoleName } from "@repo/theme/tokens";
import type { ReactNode } from "react";

export type LitMarkProps = {
  children: ReactNode;
  /** The lit letters keep their place in the word. The phone's always do. */
  tight?: boolean;
};

export type LitWordsProps = Pick<LitMarkProps, "tight"> & {
  text: string;
  /** What was searched for (`matchWords`). */
  words: readonly string[];
  /** The type role the words are drawn in, for their emoji's size on the phone. */
  role?: TypeRoleName;
};

/** The text in pieces, in order: letters or one emoji, lit or not. */
export const litPieces = ({
  text,
  words,
}: Pick<LitWordsProps, "text" | "words">) =>
  litParts(text, words).flatMap((part) =>
    part.kind === "text"
      ? part.runs.map((run) => ({ ...run, emoji: false }))
      : [{ text: part.emoji, lit: part.lit, emoji: true }],
  );
