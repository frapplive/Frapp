import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import type {
  ComposerBoxPart,
  ComposerModel,
} from "@repo/chat-core/composer-model";
import {
  color,
  composerAnatomy as anatomy,
  radius,
  size,
  text,
} from "@repo/theme/phone";
import { Glass } from "../ui/glass";
import { Symbol } from "../ui/symbol";
import { ScreenBottomEdge } from "@/lib/keyboard";

/**
 * Where the composer stands. It owns its bottom edge: a gap over the
 * keyboard, following it frame by frame, a drag included, or clear of the
 * home bar (#7626, #8028). The screens it sits in add nothing under it, and
 * its margins pass touches through to the messages under them (#7834).
 */
export function ComposerFoot({
  children,
  testID,
}: {
  children: ReactNode;
  testID?: string;
}) {
  return (
    <ScreenBottomEdge
      gap={anatomy.edge}
      pointerEvents="box-none"
      style={styles.wrap}
      testID={testID}
    >
      {children}
    </ScreenBottomEdge>
  );
}

/**
 * The box (#7627): one row, or two real rows (Paul, 2026-12-14), the words
 * on top and the tools under them, never one row left to wrap, which on the
 * phone squeezed into a line and pushed Send off the edge. The model says
 * which, and what is in each. Under the words, the plus (or dictation's
 * cancel) sits at the start and the rest at the end, as Claude's app draws
 * it.
 *
 * The words row is the same element in both shapes and the field keeps its
 * key in it, so the field is never moved or remounted and keeps its focus (a
 * focused field taken out of its parent loses it on iOS). What waits to be
 * sent sits over the words (#8179, #8187, #8755) in places of its own, so it
 * comes and goes without moving that row.
 */
export function ComposerBox({
  model,
  parts,
  quote,
  card,
  uploads,
}: {
  model: ComposerModel;
  /** Each part the model may name, keyed by its name. */
  parts: Record<ComposerBoxPart, ReactNode>;
  /** What is being replied to, changed, forwarded or posted, or `null`. */
  quote: ReactNode;
  /** The card waiting to be sent, or `null`. */
  card: ReactNode;
  /** The photos waiting to be sent, or `null`. */
  uploads: ReactNode;
}) {
  const tools = model.rows?.tools ?? null;
  const lead = tools?.[0] === "plus" || tools?.[0] === "cancel" ? 1 : 0;
  return (
    <View testID="composer-box">
      {/* A plain view: an animated frame would grow from its top while
          the box stands on its foot, lifting the box off the keyboard, or
          sinking it under, until the animation caught up (Paul,
          2026-12-19). */}
      <View
        style={[
          styles.bar,
          (model.plus !== null || model.shape === "stacked") &&
            styles.barWithPlus,
        ]}
        testID="composer-bar"
      >
        {/* The box is glass, as the tab bar is (R6Phones' `.bar`, #7834):
            the messages pass under it. Behind everything in it, and the
            shape's corner clips its blur. */}
        <Glass style={styles.glass} />
        {quote}
        {card}
        {uploads}
        <View style={styles.row} testID="composer-row">
          {(model.rows?.words ?? model.box).map((part) => parts[part])}
        </View>
        {tools ? (
          <View style={styles.row} testID="composer-tools">
            {tools.slice(0, lead).map((part) => parts[part])}
            {tools.includes("level") ? null : (
              <View key="spacer" style={styles.spacer} />
            )}
            {tools.slice(lead).map((part) => parts[part])}
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The line in the composer's place where the member can't post (a read-only
 * channel, the audit log, a thread they can't reply in): the composer's
 * glass box with the reason in it, floating where the composer would, and
 * clear of the home bar as the composer is (#7626, #7834).
 */
export function ComposerRefusal({ line }: { line: string }) {
  return (
    <ComposerFoot>
      <Glass style={styles.refusal}>
        <Text style={styles.refusalWords}>{line}</Text>
      </Glass>
    </ComposerFoot>
  );
}

/**
 * The box in the composer's place while the member is timed out or muted
 * where they are (#8299, `composerHold`): the composer's glass box, with
 * what holds it and how long is left, and no plus or Send. The draft stays
 * with the screen, so it is back in the box when this goes. Web's is
 * `ComposerHeld` in its `composer-held.tsx`.
 */
export function ComposerHeld({ hold }: { hold: ComposerHold }) {
  return (
    <ComposerFoot>
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={hold.label}
        testID="composer-held"
      >
        <Glass style={styles.held}>
          <Symbol
            name={hold.kind === "timeout" ? "time" : "mute"}
            size="small"
            tint={color.textMuted}
          />
          <Text style={styles.heldTitle} numberOfLines={1}>
            {hold.title}
          </Text>
          {hold.detail ? (
            <Text style={styles.heldLeft}>{hold.detail}</Text>
          ) : null}
        </Glass>
      </View>
    </ComposerFoot>
  );
}

// Every size, gap and colour here is the composer's anatomy
// (`composerAnatomy`), the same values web's stylesheet is written from.
const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: size.screenInset,
    paddingTop: anatomy.above,
  },
  // One line of words fills the box exactly: the field is a control tall,
  // its line centred by `fieldPad`, so the words sit level with the plus and
  // Send. As it grows they stay at its foot, as web's do.
  bar: {
    gap: anatomy.rowGap,
    minHeight: anatomy.height,
    paddingLeft: anatomy.fieldStart,
    paddingRight: anatomy.inset,
    paddingVertical: anatomy.inset,
    borderRadius: radius[anatomy.corner],
    // A field's edge, over the glass: an input's edge holds 3:1 (#6684).
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.fieldEdge,
  },
  // The box's glass, under its parts, in the box's own corner; the box draws
  // the edge, so the glass draws none of its own.
  glass: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius[anatomy.corner],
    borderWidth: 0,
  },
  // The plus sits at the field's start, so the bar's inset is the send's.
  barWithPlus: { paddingLeft: anatomy.inset },
  // A row of the box: the one row at rest, or the words and the tools
  // under them while writing (#7627).
  row: { flexDirection: "row", alignItems: "flex-end", gap: anatomy.gap },
  spacer: { flex: 1 },
  refusal: {
    minHeight: anatomy.height,
    justifyContent: "center",
    paddingHorizontal: anatomy.fieldStart,
    paddingVertical: anatomy.inset,
    borderRadius: radius[anatomy.corner],
  },
  refusalWords: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
  },
  held: {
    minHeight: anatomy.height,
    flexDirection: "row",
    alignItems: "center",
    gap: anatomy.gap,
    paddingHorizontal: anatomy.fieldStart,
    paddingVertical: anatomy.inset,
    borderRadius: radius[anatomy.corner],
  },
  heldTitle: { ...text("body", "semibold"), color: color.text, flex: 1 },
  heldLeft: {
    ...text("body"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
