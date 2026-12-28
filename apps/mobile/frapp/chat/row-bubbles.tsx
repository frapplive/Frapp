import { Fragment, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "@repo/theme/phone";
import { Bubble } from "@repo/ui/phone/bubble";
import { ReplyBubble } from "@repo/ui/phone/reply-quote";
import { RowByline, RowFace } from "./row-author";
import { RowCard } from "./row-card";
import type { RowFilesState } from "./row-files";
import { rowStyles } from "./row-styles";
import { RowWords } from "./row-words";
import type { RowParts } from "./use-row-parts";

/**
 * Whether a message's reactions ride its bubble's lower corner (#8029): when
 * they come straight under it. Under a card, files or a line they sit below,
 * as in Cozy.
 */
export function chipsRideBubble(
  parts: RowParts,
  files: RowFilesState,
  albumOffer: boolean,
): boolean {
  return (
    parts.drawsWords &&
    !parts.card &&
    !parts.forward &&
    !parts.preview &&
    !files.any &&
    !files.gif &&
    !albumOffer
  );
}

/**
 * A message in Bubbles: the face's gutter, then the stack of its byline,
 * quote, bubble and card. `under` is what sits under them.
 *
 * A function, not a component, whose card and what is under it take the same
 * keys as `lineLayout`'s: a conversation that changes layout keeps what a
 * member has open in a card (a half-typed note) or a GIF they started.
 */
export function bubbleLayout({
  parts,
  startsRun,
  endsRun,
  spoken,
  chipsOnBubble,
  under,
}: {
  parts: RowParts;
  startsRun: boolean;
  endsRun: boolean;
  /** The point a row read in turn starts at (`RowSpoken`). */
  spoken: ReactNode;
  chipsOnBubble: boolean;
  under: ReactNode;
}): ReactNode {
  const { own, sending, quote, openQuote, menu } = parts;
  return (
    <>
      {own ? null : (
        // The face's gutter is held on every row of theirs, so a stack's
        // bubbles line up; the face itself sits beside the last.
        <View style={[rowStyles.lead, styles.gutter]}>
          {endsRun ? <RowFace parts={parts} /> : null}
        </View>
      )}
      <View style={[styles.stack, own ? styles.stackOwn : styles.stackTheirs]}>
        {spoken}
        {startsRun ? <RowByline parts={parts} /> : null}
        {quote ? (
          <ReplyBubble
            quote={quote}
            onOpen={openQuote}
            onLongPress={menu.hold}
          />
        ) : null}
        {parts.drawsWords ? (
          <Bubble
            own={own}
            above={!startsRun}
            below={!endsRun}
            chips={chipsOnBubble}
            sending={sending}
          >
            <RowWords parts={parts} />
          </Bubble>
        ) : null}
        <RowCard key="card" parts={parts} />
        <Fragment key="under">{under}</Fragment>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  gutter: { justifyContent: "flex-end" },
  stack: { flex: 1, minWidth: 0, gap: space[0.5] },
  stackTheirs: { alignItems: "flex-start" },
  stackOwn: { alignItems: "flex-end" },
});
