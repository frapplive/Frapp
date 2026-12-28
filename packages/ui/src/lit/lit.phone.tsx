import { Text } from "react-native";
import { Emoji } from "../emoji/emoji.phone";
import { chapterLook } from "../look/phone";
import { litLook } from "./lit.look";
import { litPieces, type LitMarkProps, type LitWordsProps } from "./lit.model";

const useLook = chapterLook(litLook);

/** Words a search is for, lit in the line they stand in. */
export function LitMark({ children }: LitMarkProps) {
  const ui = useLook();
  return <Text {...ui("mark")}>{children}</Text>;
}

/** A text with each place a searched word appears lit. */
export function LitWords({ text, words, role = "label" }: LitWordsProps) {
  return litPieces({ text, words }).map((piece, index) => {
    const drawn = piece.emoji ? (
      <Emoji key={index} emoji={piece.text} role={role} />
    ) : (
      piece.text
    );
    return piece.lit ? <LitMark key={index}>{drawn}</LitMark> : drawn;
  });
}
