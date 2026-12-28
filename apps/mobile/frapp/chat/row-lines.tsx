import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { ChatDensity } from "@repo/chat-core/density";
import { replyAnatomy, size, space } from "@repo/theme/phone";
import { ReplyLine } from "@repo/ui/phone/reply-quote";
import { CompactLead, RowByline, RowFace } from "./row-author";
import { RowCard } from "./row-card";
import { cardHidesWords } from "./row-marks";
import { rowStyles } from "./row-styles";
import { RowWords } from "./row-words";
import type { RowParts } from "./use-row-parts";

/**
 * Where a reply's line drops from and its quote starts (`ReplyLine`): in
 * Cozy from the face's centre to the words' edge; in Compact, which has no
 * face, from the words' edge.
 */
const REPLY_ANCHOR = {
  cozy: { from: size.face / 2, to: size.face + space[2.5] },
  compact: { from: 0, to: replyAnatomy.run },
} as const;

/**
 * A message in Cozy (the face, then the name line, then the words) or in
 * Compact (the time and name leading the words' first line). `under` is what
 * sits under the words. A function for the reason `bubbleLayout` is one.
 */
export function lineLayout({
  parts,
  layout,
  startsRun,
  spoken,
  under,
}: {
  parts: RowParts;
  layout: Exclude<ChatDensity, "bubbles">;
  startsRun: boolean;
  /** A card row's point for a screen reader (`CardSpoken`). */
  spoken: ReactNode;
  under: ReactNode;
}): ReactNode {
  const { quote, openQuote, menu } = parts;
  const compact = layout === "compact";
  const leads = compact && startsRun;
  const line = (
    <>
      {compact ? null : (
        <View style={rowStyles.lead}>
          {startsRun ? <RowFace parts={parts} /> : null}
        </View>
      )}
      <View style={styles.words}>
        {spoken}
        {startsRun && !compact ? <RowByline parts={parts} /> : null}
        {/* Compact's lead rides the words' first line; a card has none,
            unless a note was typed with it, whose first line it rides. */}
        {leads && cardHidesWords(parts) ? <CompactLead parts={parts} /> : null}
        <RowWords parts={parts} leads={leads} />
        <RowCard parts={parts} />
        {under}
      </View>
    </>
  );
  if (!quote) return line;
  // The quote takes a line over the whole row, so its line can rise from the
  // face (Compact: the words' edge) into it, as web's (#8205).
  const anchor = REPLY_ANCHOR[layout];
  return (
    <View style={styles.quoted}>
      <ReplyLine
        quote={quote}
        from={anchor.from}
        to={anchor.to}
        onOpen={openQuote}
        onLongPress={menu.hold}
      />
      <View style={styles.quotedRow}>{line}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { flex: 1, minWidth: 0 },
  quoted: { flex: 1, minWidth: 0 },
  quotedRow: { flexDirection: "row", gap: space[2.5] },
});
