import { StyleSheet } from "react-native";
import { StatusGlyph } from "@repo/ui/phone/status";
import { STATUS_WORDS, type StatusSymbolName } from "@repo/validation";
import { radius, size } from "@repo/theme/phone";
import { HoverWord } from "./hover-word";

type StatusSymbolProps = {
  status: StatusSymbolName;
  /** The screen's own word for it, in place of the status's default: "Here", "Approved". */
  word?: string;
  /** A second, quieter line: "Luke Anders · Monday, November 2". */
  detail?: string;
};

/**
 * Status as a symbol, with its word on a tap: a green check
 * circle, a yellow clock, a grey dash, a red cross, two yellow overlapping
 * circles. Never a text pill. The same names on the same glyphs as web,
 * where the word shows on hover.
 *
 * `late` and `waiting` are one glyph (R7Phones' Late is R9bHours' Waiting
 * for approval), and the word is what tells them apart. It is a button, so
 * a screen reader reads the word, not a colour.
 */
export function StatusSymbol({ status, word, detail }: StatusSymbolProps) {
  return (
    <HoverWord
      word={word ?? STATUS_WORDS[status]}
      detail={detail}
      style={styles.button}
    >
      <StatusGlyph status={status} />
    </HoverWord>
  );
}

const styles = StyleSheet.create({
  button: {
    width: size.statusButton,
    height: size.statusButton,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
