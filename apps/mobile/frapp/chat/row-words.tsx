import { StyleSheet, Text } from "react-native";
import { text } from "@repo/theme/phone";
import { CONVERSATION_QUIET_INK } from "../ui/on-wash";
import { useAccent } from "@repo/ui/phone/around";
import { MessageBody } from "./message-body";
import { CompactLead } from "./row-author";
import { cardHidesWords, rowMarks } from "./row-marks";
import { rowStyles } from "./row-styles";
import type { RowParts } from "./use-row-parts";

/**
 * Whether a message draws a line of words. Words that draw nothing (`---`, a
 * lone `#`) leave no empty line, unless Edited or Compact's lead has to sit
 * somewhere; a card stands in for them, unless a note was typed with it.
 */
export function drawsWords(parts: RowParts, leads = false): boolean {
  if (cardHidesWords(parts)) return false;
  return !parts.parsed?.empty || leads || rowMarks(parts).inline.length > 0;
}

/** A message's words, with Compact's lead before them and the marks after. */
export function RowWords({
  parts,
  leads = false,
}: {
  parts: RowParts;
  /** Compact, where a run starts: the time and name lead the first line. */
  leads?: boolean;
}) {
  const accent = useAccent();
  const { parsed, own, words, onChip } = parts;
  const ink = own ? { color: accent.onPrimary } : null;
  if (!drawsWords(parts, leads)) return null;
  const lead = leads ? <CompactLead parts={parts} /> : null;
  if (!parsed)
    return (
      <Text style={[styles.body, styles.quiet, ink]}>
        {lead}
        {words}
      </Text>
    );
  const { inline } = rowMarks(parts);
  return (
    <MessageBody
      parsed={parsed}
      leading={lead}
      trailing={
        inline.length > 0 ? (
          <Text style={[rowStyles.small, ink]}>
            {inline.map((mark) => ` ${mark}`).join("")}
          </Text>
        ) : null
      }
      onAccent={own}
      onChip={onChip}
    />
  );
}

const styles = StyleSheet.create({
  body: text("body"),
  quiet: { color: CONVERSATION_QUIET_INK },
});
