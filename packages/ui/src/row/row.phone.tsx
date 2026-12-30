import { type ReactNode, useRef, useState } from "react";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { settingTestId } from "@repo/hooks/settings-search";
import { color, size, space, text } from "@repo/theme/phone";
import { moreLabel } from "@repo/validation";
import { emojiText } from "../emoji/emoji.phone";
import { useGroupStands } from "../group/group.phone";
import { IconButton } from "../icon-button/icon-button.phone";
import { LitWords } from "../lit/lit.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { type MenuEntry, useThingMenu } from "../menu/menu.phone";
import { pressTag } from "../press-name/press-name.phone";
import { SkeletonWords } from "../skeleton/skeleton.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";
import { rowLook } from "./row.look";
import { rowPicks, type RowSaid } from "./row.model";

export type { RowEmphasis, RowSaid, RowSize, RowTone } from "./row.model";

const ui = phoneLook(rowLook);

type RowProps = RowSaid & {
  /** A face, a symbol on a tile, a time. */
  lead?: ReactNode;
  /**
   * A control before the row's words that takes its own press (a
   * suggestion's upvote, #8869). `lead` is part of the row's press.
   */
  leadControl?: ReactNode;
  title: string;
  /**
   * Drawn in the title's words' place: Search's row that names Frapp
   * Intelligence by its mark (#8548). `title` still says it aloud.
   */
  titleMark?: ReactNode;
  /**
   * A search's words to light in the title where they appear (R15Directory's
   * "Search": a name with the match lit), as web's `lit`.
   */
  lit?: readonly string[];
  /** One line: the facts people decide by, in the same order on both apps. */
  meta?: string;
  /** The meta line is still being read: a bar holds its place. */
  metaComing?: boolean;
  /**
   * What the meta line opens with, in the ok green, a dot apart from the
   * rest: "Until 8:30 PM" on an event that is on (#8304).
   */
  metaLive?: string;
  /** After the meta line, on the same line: the faces of who upvoted. */
  metaEnd?: ReactNode;
  /** The standing's symbol before the meta line, in its tone. */
  metaSymbol?: SymbolName;
  /**
   * A role's own colour the meta line wears: a member's title in a
   * channel's members (Paul, 2026-12-17), as web's members pane paints it.
   */
  metaTint?: string | null;
  /**
   * A planned second line under the meta, cut to one line: when an
   * invitation was sent. A line of its own, never a wrapped meta, so a long
   * name never breaks the row. Most rows have none.
   */
  detail?: string;
  /**
   * At the trailing edge: an arrow, a date, a count, or a control of its
   * own (a status symbol, the one action done most). A control inside it
   * takes its own press; anywhere else on the row opens the thing.
   */
  trailing?: ReactNode;
  /**
   * The row unfolds more under it instead of opening a page, and whether it
   * has: its arrow points down while it is.
   */
  unfolded?: boolean;
  /** A press picks what the row is set to, beside it: its arrow points down. */
  picks?: boolean;
  /**
   * Controls or a line of their own under the words, on the words' edge: a
   * vote's answers (#7674). The lead and the trailing thing then stand at the
   * row's top. Only for a row that opens nothing and has no menu.
   */
  under?: ReactNode;
  /** Opens the row's thing. The whole row takes the press. */
  onOpen?: () => void;
  /**
   * A finger has landed on the row, before it lifts: what the row opens can
   * start loading (Settings' lists, #7605).
   */
  onPressIn?: () => void;
  /**
   * Press and hold, for a row inside something that has its own: a card in
   * chat, whose message's sheet a hold opens. A row with a `menu` opens that.
   */
  onHold?: () => void;
  /** The thing's menu: a long press opens it, the same rows as its More button. */
  menu?: readonly MenuEntry[];
  /**
   * A tap opens the menu too, beside the row: one that has a few actions and
   * no page. `onOpen` still hears the tap.
   */
  tapsMenu?: boolean;
  /**
   * Draws the menu's "..." at the row's trailing edge, the visible way in
   * to what a long press opens, as web's rows have (#7900, Paul's
   * 2026-12-14 brief: rows with a menu show it). Nothing is drawn while the
   * menu is empty.
   */
  more?: boolean;
  /**
   * Actions a screen reader offers on the row beside its menu's (a rotor
   * entry on VoiceOver, TalkBack's actions menu), for what a finger does by
   * a gesture no screen reader can discover: the Chat list's swipe back to
   * the last conversation (#7155).
   */
  spokenActions?: readonly SpokenAction[];
};

/** A screen-reader action on a row (`spokenActions`). */
export type SpokenAction = { label: string; onSelect: () => void };

/** The arrow at the end of a row that opens a page, or unfolds more under it. */
export function RowArrow({ unfolded = false }: { unfolded?: boolean }) {
  const arrow = ui("arrow");
  return (
    <View {...arrow}>
      <Symbol
        name={unfolded ? "expand" : "open"}
        size="small"
        tint={colorsOf(arrow).color}
      />
    </View>
  );
}

/** What a row is set to, in a word at its end. */
export function RowValue({ children }: { children: string }) {
  const value = ui("value", { by: "touch" });
  return (
    <Text
      testID={value.testID}
      style={[value.style, styles.value]}
      numberOfLines={1}
    >
      {children}
    </Text>
  );
}

/** How many lines a row's words may take, `undefined` for as many as they need. */
const linesOf = (wrap: RowSaid["wrap"]) =>
  wrap === "whole" ? undefined : wrap ? 2 : 1;

/** Spoken actions are named apart from the menu's, which go by place. */
const SPOKEN_PREFIX = "spoken-";

/**
 * The compact list row: a lead, a title, one meta line and a trailing
 * thing. A row only opens its thing; every other action lives on the
 * thing's own page. The title and the meta line each stay on
 * one line and truncate: a long name never breaks the row.
 */
export function Row(props: RowProps) {
  return <RowView {...props} />;
}

/**
 * A row, or a radio row (`radio`): the press is the same; a screen reader
 * hears a radio, checked or not, where a row is a button.
 */
export function RowView({
  lead,
  leadControl,
  title,
  titleMark,
  lit,
  meta,
  metaComing = false,
  metaTone = "muted",
  metaLive,
  metaEnd,
  metaSymbol,
  metaTint = null,
  detail,
  wrap = false,
  trailing,
  value,
  unfolded,
  picks = false,
  under,
  size: step = "large",
  emphasis = "normal",
  onOpen,
  onPressIn,
  onHold,
  current = false,
  menu,
  tapsMenu = false,
  more = false,
  label,
  track,
  spokenActions,
  danger = false,
  radio = false,
  setting,
}: RowProps & { radio?: boolean }) {
  const [pressed, setPressed] = useState(false);
  const stands = useGroupStands() === "bare" ? "bare" : undefined;
  const wears = rowPicks({ size: step, emphasis, danger, metaTone });
  const titled = ui("title", { ...wears.title, by: "touch" });
  const facts = ui("meta", {
    ...wears.meta,
    standing: metaSymbol ? "meta" : undefined,
  });
  const named =
    label ?? [title, value, metaLive, meta, detail].filter(Boolean).join(", ");
  const recorded = track ?? setting;
  const valued = value !== undefined;
  const metaLine =
    metaComing && !meta && !metaLive ? (
      <SkeletonWords size="meta" width="short" />
    ) : meta || metaLive ? (
      <Text
        numberOfLines={linesOf(wrap)}
        testID={facts.testID}
        style={[
          facts.style,
          metaTint ? { color: metaTint } : null,
          metaSymbol || metaEnd ? styles.metaBeside : null,
        ]}
      >
        {metaLive ? (
          <>
            <Text style={{ color: color.ok }}>{metaLive}</Text>
            {meta ? ` · ${meta}` : null}
          </>
        ) : (
          meta
        )}
      </Text>
    ) : null;
  const leading = lead ? <View style={styles.lead}>{lead}</View> : null;
  const lines = (
    <>
      <Text
        // An emoji in the title is an image, so the words name themselves
        // where no row around them does (the head of a sheet).
        accessibilityLabel={title}
        numberOfLines={linesOf(wrap)}
        {...titled}
      >
        {titleMark ? (
          titleMark
        ) : lit && lit.length > 0 ? (
          <LitWords text={title} words={lit} role="bodyLarge" />
        ) : (
          emojiText(title, "bodyLarge")
        )}
      </Text>
      {metaSymbol && metaLine ? (
        <View style={styles.standing}>
          <Symbol name={metaSymbol} size="small" tint={colorsOf(facts).color} />
          {metaLine}
        </View>
      ) : metaEnd ? (
        <View style={styles.standing}>
          {metaLine}
          {metaEnd}
        </View>
      ) : (
        metaLine
      )}
      {detail ? (
        <Text {...ui("detail")} numberOfLines={1}>
          {detail}
        </Text>
      ) : null}
    </>
  );
  // A name beside a value takes the width it needs. A second line under it
  // may run to any length, so there the value takes its own width instead.
  const nameFirst = Boolean(value) && !metaLine && !detail;
  const words = (
    <>
      {leading}
      <View style={[styles.words, nameFirst && styles.wordsValued]}>
        {lines}
      </View>
    </>
  );
  const box = useRef<View>(null);
  const thing = useThingMenu(menu, { label: named, box });
  const pressable = Boolean(onOpen) || thing.has;
  const moreButton =
    more && thing.has ? (
      <IconButton
        symbol="more"
        label={moreLabel(title)}
        track={recorded ? `${recorded}: more` : "Row more"}
        size="small"
        held={thing.isOpen}
        onPress={thing.open}
      />
    ) : null;
  const end =
    trailing || moreButton || valued ? (
      <>
        {valued ? (
          <>
            {value ? <RowValue>{value}</RowValue> : null}
            {onOpen ? <RowArrow unfolded={unfolded || picks} /> : null}
          </>
        ) : null}
        {trailing}
        {moreButton}
      </>
    ) : null;
  // Inside a screen-wide swipe (the Chat list's), the release of a slide
  // that started on the row is the swipe's, never a tap (`packages/ui/src/swipe-claim`).
  const open = useGuardedBySwipe(
    tapsMenu && thing.has
      ? (event: GestureResponderEvent) => {
          thing.open(event);
          onOpen?.();
        }
      : onOpen && (() => onOpen()),
  );
  const press = {
    onPress: open,
    onPressIn: () => {
      setPressed(true);
      onPressIn?.();
    },
    onPressOut: () => setPressed(false),
    onLongPress: thing.onLongPress ?? onHold,
  };
  const down = (pressed || thing.isOpen) && pressable && !current;
  const row = ui("row", {
    ...wears.row,
    stands,
    current: current ? "row" : undefined,
    press: down ? "row" : undefined,
  });
  // A Settings entry is found on its screen by the row that draws it.
  const testID = setting ? settingTestId(setting) : row.testID;
  if (under) {
    return (
      <View testID={testID} style={[row.style, styles.rowTop]}>
        {leading}
        <View style={styles.column}>
          <View style={styles.top}>
            <View accessible accessibilityLabel={named} style={styles.words}>
              {lines}
            </View>
            {trailing ? <View style={styles.beside}>{trailing}</View> : null}
          </View>
          {under}
        </View>
      </View>
    );
  }
  return (
    <View ref={box} collapsable={false} testID={testID} style={row.style}>
      {leadControl ? (
        <View style={styles.leadControl}>{leadControl}</View>
      ) : null}
      {pressable ? (
        <Pressable
          {...pressTag(recorded)}
          accessibilityRole={radio ? "radio" : "button"}
          accessibilityLabel={named}
          accessibilityState={
            radio
              ? { checked: current }
              : { selected: current || undefined, expanded: unfolded }
          }
          {...withSpoken(thing.actions, spokenActions)}
          style={[styles.main, nameFirst && styles.mainValued]}
          {...press}
        >
          {words}
        </Pressable>
      ) : (
        <View
          accessible
          accessibilityLabel={named}
          // A radio in a group that can't change (a closed form's answer)
          // still says which one is picked; a current row says it's held.
          accessibilityRole={radio ? "radio" : undefined}
          accessibilityState={
            radio
              ? { checked: current, disabled: true }
              : current
                ? { selected: true }
                : undefined
          }
          style={[styles.main, nameFirst && styles.mainValued]}
        >
          {words}
        </View>
      )}
      {end ? (
        pressable ? (
          // The row's press reaches to its edge; a control inside takes its
          // own. Not one accessible element, so that control stays reachable.
          <Pressable
            {...pressTag(recorded)}
            accessible={false}
            style={[
              styles.trailing,
              Boolean(value) &&
                (nameFirst ? styles.trailingValued : styles.trailingBeside),
            ]}
            {...press}
          >
            <View style={styles.trailingLine}>{end}</View>
          </Pressable>
        ) : (
          <View
            style={[
              styles.trailing,
              Boolean(value) &&
                (nameFirst ? styles.trailingValued : styles.trailingBeside),
            ]}
          >
            <View style={styles.trailingLine}>{end}</View>
          </View>
        )
      ) : null}
      {thing.node}
    </View>
  );
}

/** The menu's actions, then the spoken ones. */
function withSpoken(
  actions: {
    accessibilityActions: { name: string; label: string }[];
    onAccessibilityAction: (event: AccessibilityActionEvent) => void;
  },
  spoken: readonly SpokenAction[] | undefined,
) {
  if (!spoken || spoken.length === 0) return actions;
  return {
    accessibilityActions: [
      ...actions.accessibilityActions,
      ...spoken.map((action, index) => ({
        name: `${SPOKEN_PREFIX}${index}`,
        label: action.label,
      })),
    ],
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      const name = event.nativeEvent.actionName;
      if (name.startsWith(SPOKEN_PREFIX)) {
        spoken[Number(name.slice(SPOKEN_PREFIX.length))]?.onSelect();
      } else {
        actions.onAccessibilityAction(event);
      }
    },
  };
}

const styles = StyleSheet.create({
  main: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingLeft: size.controlInset,
    paddingRight: space[3],
    paddingVertical: space[1.5],
  },
  // A row with something under its words: all of it starts at the row's top.
  rowTop: {
    alignItems: "flex-start",
    gap: space[3],
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
  },
  column: { flex: 1, gap: space[2] },
  top: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  // Level with the title's first line, however far it wraps.
  beside: {
    minHeight: text("bodyLarge").lineHeight,
    justifyContent: "center",
  },
  lead: { flexShrink: 0, alignItems: "center", justifyContent: "center" },
  // The words' own inset is the gap after it.
  leadControl: {
    flexShrink: 0,
    justifyContent: "center",
    paddingLeft: size.controlInset,
  },
  words: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  standing: { flexDirection: "row", alignItems: "center", gap: space[1.5] },
  metaBeside: { flexShrink: 1 },
  // A control in a row is centred on the row, with the same gap on its
  // right as the row's words have on the left (#6706). The column centres
  // whatever it holds: a pill, a chip or a switch hugs with `alignSelf`,
  // which a row's own `alignItems` could not centre.
  trailing: {
    flexShrink: 0,
    justifyContent: "center",
    paddingRight: size.controlInset,
  },
  // The row's name gives way last: beside a value it takes the width it needs,
  // and the value is cut to what is left. The value's side starts at nothing
  // and grows, rather than shrinking beside the name: a name asked to shrink
  // by a fraction of a point loses its last letters. (`flex: 1` would hold the
  // name's basis at 0 on the phone whatever `flexBasis` says.)
  mainValued: { flexGrow: 0, flexShrink: 1, flexBasis: "auto" },
  wordsValued: { flexBasis: "auto" },
  trailingBeside: { maxWidth: "50%" },
  trailingValued: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 0,
    minWidth: size.rowValue,
  },
  value: { flexShrink: 1, textAlign: "right" },
  trailingLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
