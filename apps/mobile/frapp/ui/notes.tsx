import type { ReactNode } from "react";
import { StyleSheet } from "react-native";
import type { PaperBox } from "@repo/hooks/paper-box";
import { Note, type NoteLay } from "@repo/ui/phone/note";
import { paper } from "@repo/theme/paper";
import { emojiText } from "./emoji";
import { BoxPress, type PaperAction, PressedPaper } from "./paper";
import { Symbol, type SymbolName } from "./symbol";

/** A note under a finger. */
export function PressedNote({
  title,
  line,
  late = false,
  symbol,
  lead,
  box = null,
  lay,
  ...press
}: {
  track: string;
  title: string;
  line: string;
  late?: boolean;
  /** What it is, where there is no box. */
  symbol: SymbolName;
  /** Whose it is, drawn in the symbol's place: a face. */
  lead?: ReactNode;
  box?: PaperBox | null;
  lay: NoteLay;
  menu?: readonly (PaperAction | "separator")[];
  onPressIn?: () => void;
  onOpen?: () => void;
}) {
  return (
    <PressedPaper
      {...press}
      title={title}
      label={`${title}, ${line}`}
      over={box ? <BoxPress box={box} corner={lay.size === "square"} /> : null}
      style={styles.note}
    >
      <Note
        title={emojiText(title, "title")}
        line={line}
        late={late}
        box={box ? (box.done ? "done" : "open") : undefined}
        lead={
          lead ?? <Symbol name={symbol} size="large" tint={paper.stampRust} />
        }
        {...lay}
      />
    </PressedPaper>
  );
}

const styles = StyleSheet.create({ note: { flex: 1 } });
