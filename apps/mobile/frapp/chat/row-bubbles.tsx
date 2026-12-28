import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { color, opacity, radius, space } from "@repo/theme/phone";
import { useAccent } from "@repo/ui/phone/around";
import { ReplyBubble } from "@repo/ui/phone/reply-quote";
import { RowByline, RowFace } from "./row-author";
import { RowCard } from "./row-card";
import type { RowFilesState } from "./row-files";
import { rowMarks } from "./row-marks";
import { rowStyles } from "./row-styles";
import { drawsWords, RowWords } from "./row-words";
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
    drawsWords(parts) &&
    !parts.card &&
    !parts.forward &&
    !parts.preview &&
    !files.any &&
    !files.gif &&
    !albumOffer &&
    rowMarks(parts).under.length === 0
  );
}

/**
 * A bubble's corners: round, except on the speaker's side toward a bubble
 * of the same stack, which tucks (top on a follow-on, bottom on all but the
 * last).
 */
function tucked(own: boolean, startsRun: boolean, endsRun: boolean) {
  const top = startsRun ? radius.bubble : radius.bubbleTucked;
  const bottom = endsRun ? radius.bubble : radius.bubbleTucked;
  return own
    ? { borderTopRightRadius: top, borderBottomRightRadius: bottom }
    : { borderTopLeftRadius: top, borderBottomLeftRadius: bottom };
}

/** The words in their bubble; a send in flight dims it, not the row. */
function Bubble({
  parts,
  startsRun,
  endsRun,
  underChips,
}: {
  parts: RowParts;
  startsRun: boolean;
  endsRun: boolean;
  /** The reactions ride its lower corner, so it leaves them room. */
  underChips: boolean;
}) {
  const accent = useAccent();
  const { own, sending } = parts;
  return (
    <View
      testID={own ? "bubble-own" : "bubble-theirs"}
      style={[
        styles.bubble,
        own ? { backgroundColor: accent.primary } : styles.bubbleTheirs,
        tucked(own, startsRun, endsRun),
        sending && styles.bubbleSending,
        underChips && styles.bubbleUnderChips,
      ]}
    >
      <RowWords parts={parts} />
    </View>
  );
}

/**
 * A message in Bubbles: the face's gutter, then the stack of its byline,
 * quote, bubble and card. `under` is what sits under them.
 *
 * A function, not a component, and its pieces in the same places as
 * `lineLayout`'s: a conversation that changes layout keeps what a member has
 * open in a card (a half-typed note) or a GIF they started.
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
  /** A card row's point for a screen reader (`CardSpoken`). */
  spoken: ReactNode;
  chipsOnBubble: boolean;
  under: ReactNode;
}): ReactNode {
  const { own, quote, openQuote, menu } = parts;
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
        {drawsWords(parts) ? (
          <Bubble
            parts={parts}
            startsRun={startsRun}
            endsRun={endsRun}
            underChips={chipsOnBubble}
          />
        ) : null}
        <RowCard parts={parts} />
        {under}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  gutter: { justifyContent: "flex-end" },
  stack: { flex: 1, minWidth: 0, gap: space[0.5] },
  stackTheirs: { alignItems: "flex-start" },
  stackOwn: { alignItems: "flex-end" },
  bubble: {
    // At most 80% of the row on the phone.
    maxWidth: "80%",
    borderRadius: radius.bubble,
    paddingHorizontal: space[3],
    paddingVertical: space[1.5],
  },
  bubbleTheirs: {
    backgroundColor: color.raised,
    // Load-bearing: raised on the pane is about 1.1:1, too faint to be an
    // edge alone.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
  },
  bubbleSending: { opacity: opacity.inFlight },
  // Room under the words for the chips riding the bubble's corner.
  bubbleUnderChips: { paddingBottom: space[1.5] + space[2] },
});
