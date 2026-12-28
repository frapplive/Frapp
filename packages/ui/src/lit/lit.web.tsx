import { Emoji } from "../emoji/emoji.web";
import { webLook } from "../look/web";
import type { LitLook } from "./lit.look";
import { litPieces, type LitMarkProps, type LitWordsProps } from "./lit.model";

const uiClass = webLook<LitLook>("lit");

/** Words a search is for, lit in the line they stand in. */
export function LitMark({ children, tight }: LitMarkProps) {
  return (
    <mark className={uiClass("mark", { room: tight ? undefined : "own" })}>
      {children}
    </mark>
  );
}

/** A text with each place a searched word appears lit. */
export function LitWords({ text, words, tight }: LitWordsProps) {
  return litPieces({ text, words }).map((piece, index) => {
    const drawn = piece.emoji ? (
      <Emoji key={index} emoji={piece.text} />
    ) : (
      piece.text
    );
    return piece.lit ? (
      <LitMark key={index} tight={tight}>
        {drawn}
      </LitMark>
    ) : (
      drawn
    );
  });
}
