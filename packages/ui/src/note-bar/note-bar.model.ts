import type { MessageLineAction } from "../message-line/message-line.model";
import type { SymbolName } from "../symbol/symbol.model";

export type NoteBarLine = {
  symbol: SymbolName;
  says: string;
  action: MessageLineAction;
};

export type NoteBarProps = {
  /** What the notes are about, for a screen reader. */
  label: string;
  lines: readonly NoteBarLine[];
  dismiss: { label: string; onPress: () => void };
};
