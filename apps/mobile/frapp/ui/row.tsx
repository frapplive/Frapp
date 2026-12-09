import {
  Children,
  Fragment,
  isValidElement,
  type ReactNode,
  useState,
} from "react";
import {
  type AccessibilityActionEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import { color, radius, size, space, text } from "../theme";
import { emojiText } from "./emoji";
import { LitWords } from "./lit";
import { type MenuEntry, useThingMenu } from "./menu";

/**
 * A group: rows on one edged surface, ruled apart by a line. A list is rows
 * in a group, never a card around every row (principle 16, P3.6). On the
 * phone a group is the pane itself: it takes the pane's surface and corners
 * and sits inside the screen's inset (the boards' `.fone .grp`).
 */
export function Group({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <View style={styles.group} accessibilityRole="list">
      {rows.map((row, index) => (
        // The row's own key, so what a row holds (an open menu) stays with
        // its item when the list reorders.
        <Fragment key={isValidElement(row) && row.key ? row.key : index}>
          {index > 0 ? <View style={styles.rule} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export type RowSize = "large" | "base" | "compact";
export type RowEmphasis = "normal" | "unread" | "read";

type RowProps = {
  /** A face, a symbol on a tile, a time. */
  lead?: ReactNode;
  title: string;
  /**
   * A search's words to light in the title where they appear (R15Directory's
   * "Search": a name with the match lit), as web's `lit`.
   */
  lit?: readonly string[];
  /** One line: the facts people decide by, in the same order on both apps. */
  meta?: string;
  /**
   * At the trailing edge: an arrow, a date, a count, or a control of its
   * own (a status symbol, the one action done most). A control inside it
   * takes its own press; anywhere else on the row opens the thing.
   */
  trailing?: ReactNode;
  /**
   * `large` (60) is the phone's own list row, a title over a meta line.
   * `base` (52) and `compact` (44) are web's two, for a row that is only a
   * title and for a long plain list.
   */
  size?: RowSize;
  /** For a list that marks what is new: unread is white and bold, read is grey. */
  emphasis?: RowEmphasis;
  /** Opens the row's thing. The whole row takes the press. */
  onOpen?: () => void;
  /** This row's thing is the one that is open or picked. */
  current?: boolean;
  /** The thing's menu: a long press opens it, the same rows as its More button (P7.4). */
  menu?: readonly MenuEntry[];
  /**
   * `sheet` opens the menu as a sheet headed by this row, which stays in
   * view: a file, a message (R4Phones2). `menu` is the short menu at the
   * finger.
   */
  menuAs?: "menu" | "sheet";
  /** What a screen reader hears, when the title and the meta line aren't it. */
  label?: string;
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

/** Spoken actions are named apart from the menu's, which go by place. */
const SPOKEN_PREFIX = "spoken-";

/**
 * The compact list row: a lead, a title, one meta line and a trailing
 * thing. A row only opens its thing; every other action lives on the
 * thing's own page (principle 1). The title and the meta line each stay on
 * one line and truncate: a long name never breaks the row (P5.1).
 */
export function Row({
  lead,
  title,
  lit,
  meta,
  trailing,
  size: step = "large",
  emphasis = "normal",
  onOpen,
  current = false,
  menu,
  menuAs = "menu",
  label,
  spokenActions,
}: RowProps) {
  const [pressed, setPressed] = useState(false);
  const named = label ?? (meta ? `${title}, ${meta}` : title);
  const words = (
    <>
      {lead ? <View style={styles.lead}>{lead}</View> : null}
      <View style={styles.words}>
        <Text
          // An emoji in the title is an image, so the words name themselves
          // where no row around them does (the head of a sheet).
          accessibilityLabel={title}
          numberOfLines={1}
          style={[
            styles.title,
            emphasis === "unread" && styles.titleUnread,
            emphasis === "read" && styles.titleRead,
          ]}
        >
          {lit && lit.length > 0 ? (
            <LitWords text={title} words={lit} role="bodyLarge" />
          ) : (
            emojiText(title, "bodyLarge")
          )}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={styles.meta}>
            {meta}
          </Text>
        ) : null}
      </View>
    </>
  );
  const thing = useThingMenu(menu, {
    label: named,
    head:
      menuAs === "sheet" ? <View style={styles.head}>{words}</View> : undefined,
  });
  const pressable = Boolean(onOpen) || thing.has;
  // Inside a screen-wide swipe (the Chat list's), the release of a slide
  // that started on the row is the swipe's, never a tap (`lib/swipe-claim.ts`).
  const open = useGuardedBySwipe(onOpen) ?? undefined;
  const press = {
    onPress: open,
    onPressIn: () => setPressed(true),
    onPressOut: () => setPressed(false),
    onLongPress: thing.onLongPress,
  };
  return (
    <View
      style={[
        styles.row,
        step === "base" && styles.rowBase,
        step === "compact" && styles.rowCompact,
        current && styles.current,
        pressed && pressable && !current && styles.pressed,
      ]}
    >
      {pressable ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={named}
          accessibilityState={{ selected: current || undefined }}
          {...withSpoken(thing.actions, spokenActions)}
          style={styles.main}
          {...press}
        >
          {words}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={named} style={styles.main}>
          {words}
        </View>
      )}
      {trailing ? (
        pressable ? (
          // The row's press reaches to its edge; a control inside takes its
          // own. Not one accessible element, so that control stays reachable.
          <Pressable accessible={false} style={styles.trailing} {...press}>
            <View style={styles.trailingLine}>{trailing}</View>
          </Pressable>
        ) : (
          <View style={styles.trailing}>
            <View style={styles.trailingLine}>{trailing}</View>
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
  group: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
    overflow: "hidden",
  },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  row: {
    flexDirection: "row",
    alignItems: "stretch",
    minHeight: size.rowLarge,
  },
  rowBase: { minHeight: size.row },
  rowCompact: { minHeight: size.rowCompact },
  current: { backgroundColor: color.held },
  pressed: { backgroundColor: color.fillHover },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingLeft: size.controlInset,
    paddingRight: space[3],
    paddingVertical: space[1.5],
  },
  head: { flexDirection: "row", alignItems: "center", gap: space[3] },
  lead: { flexShrink: 0, alignItems: "center", justifyContent: "center" },
  words: { flex: 1 },
  title: { ...text("bodyLarge", "semibold"), color: color.text },
  titleUnread: { ...text("bodyLarge", "bold") },
  titleRead: { ...text("bodyLarge", "regular"), color: color.textMuted },
  meta: { ...text("meta"), color: color.textMuted },
  // A control in a row is centred on the row, with the same gap on its
  // right as the row's words have on the left (#6706). The column centres
  // whatever it holds: a pill, a chip or a switch hugs with `alignSelf`,
  // which a row's own `alignItems` could not centre.
  trailing: {
    flexShrink: 0,
    justifyContent: "center",
    paddingRight: size.controlInset,
  },
  trailingLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
