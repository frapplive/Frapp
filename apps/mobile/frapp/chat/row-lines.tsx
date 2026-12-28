import { Fragment, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { ChatDensity } from "@repo/chat-core/density";
import { MessageLead, QuotedMessage } from "@repo/ui/phone/message-frame";
import { RowByline, RowFace, RowLead } from "./row-author";
import { RowCard } from "./row-card";
import { RowWords } from "./row-words";
import type { RowParts } from "./use-row-parts";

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
  /** The point a row read in turn starts at (`RowSpoken`). */
  spoken: ReactNode;
  under: ReactNode;
}): ReactNode {
  const { quote, openQuote, menu, sending, drawsWords } = parts;
  const compact = layout === "compact";
  const lead = compact && startsRun ? <RowLead parts={parts} /> : null;
  const line = (
    <>
      <MessageLead density={layout}>
        {startsRun ? <RowFace parts={parts} /> : null}
      </MessageLead>
      <View style={styles.words}>
        {spoken}
        {startsRun && !compact ? <RowByline parts={parts} /> : null}
        {/* With no words for it to lead, it takes a line of its own. */}
        {drawsWords ? (
          <RowWords parts={parts} sending={sending} lead={lead} />
        ) : (
          lead
        )}
        <RowCard key="card" parts={parts} />
        <Fragment key="under">{under}</Fragment>
      </View>
    </>
  );
  return quote ? (
    <QuotedMessage
      density={layout}
      quote={quote}
      onOpen={openQuote}
      onLongPress={menu.hold}
    >
      {line}
    </QuotedMessage>
  ) : (
    line
  );
}

const styles = StyleSheet.create({ words: { flex: 1, minWidth: 0 } });
