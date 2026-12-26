import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { STATUS_WORDS, type StatusSymbolName } from "@repo/validation";
import { color, radius, size } from "@repo/theme/phone";
import { HoverWord } from "./hover-word";
import { Symbol, type SymbolName } from "./symbol";

/** Late is the same yellow clock as waiting. */
const GLYPH: Record<StatusSymbolName, SymbolName> = {
  done: "done",
  waiting: "waiting",
  late: "waiting",
  excused: "excused",
  absent: "absent",
  duplicate: "possibleDuplicate",
};

const TINT: Record<StatusSymbolName, string> = {
  done: color.ok,
  waiting: color.warn,
  late: color.warn,
  excused: color.textFaint,
  absent: color.bad,
  duplicate: color.warn,
};

type StatusSymbolProps = {
  status: StatusSymbolName;
  /** The screen's own word for it, in place of the status's default: "Here", "Approved". */
  word?: string;
  /** A second, quieter line: "Luke Anders · Monday, November 2". */
  detail?: string;
};

/** The status's picture alone, for where its word is read with what it is on. */
export function StatusGlyph({
  status,
  size,
}: {
  status: StatusSymbolName;
  size?: ComponentProps<typeof Symbol>["size"];
}) {
  return <Symbol name={GLYPH[status]} size={size} tint={TINT[status]} />;
}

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
