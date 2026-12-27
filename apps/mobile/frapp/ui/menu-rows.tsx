import { type ReactNode, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { CONTROL_WORDS, menuOrder } from "@repo/validation";
import {
  color,
  lifted,
  radius,
  scrollbar,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/**
 * One row of a menu, or the line between two groups: the same shape as
 * web's, so a thing's menu is written the same way on both apps.
 *
 * How to write one: the actions done most come first; every row has a
 * symbol; rare rows come last, after a line; the destructive row is red and
 * last of all. Only what the person may do is listed: nothing is greyed for
 * lack of permission. `disabled` is for a row that can't be done right now.
 */
export type MenuEntry =
  | "separator"
  | {
      /** What it does. Sentence case, no ellipsis. */
      label: string;
      /**
       * The name its presses are recorded under (#8313), when the label is
       * built at runtime. Fixed wording needs none (`press-name`).
       */
      track?: string;
      /** Its symbol. Required: a symbol on every row. */
      icon: SymbolName;
      onSelect: () => void;
      /** A second, quieter line under the label. */
      detail?: string;
      /** It opens somewhere else: an arrow at the trailing edge. */
      opens?: boolean;
      /** Destroys something: red, and last. */
      danger?: boolean;
      /** Can't be done right now. */
      disabled?: boolean;
      /** A row that is a choice, and is the one chosen. */
      checked?: boolean;
      /**
       * The row opens a second, short list in this one's place, under a row
       * that names it and leads back, as web's narrow menus do (#9039): the
       * flags, the days a task can move to. `onSelect` is not called.
       */
      submenu?: readonly MenuEntry[];
    };

export type MenuAction = Exclude<MenuEntry, "separator">;

/** One of the few at a menu's head: its symbol over one word. */
export type MenuTile = MenuAction & { word: string };

/** The list open at the end of `path`, and as much of the path as is there. */
function listAt(entries: readonly MenuEntry[], path: readonly string[]) {
  let shown = entries;
  const open: MenuAction[] = [];
  for (const label of path) {
    const row = shown.find(
      (entry): entry is MenuAction =>
        entry !== "separator" && entry.label === label,
    );
    if (!row?.submenu) break;
    shown = row.submenu;
    open.push(row);
  }
  return { shown, open };
}

/**
 * A list that scrolls when there is more in it than room. It is cut through
 * the middle of a row then, since one that ended between two would look whole
 * and hide that there is more, Delete most often. A picker's list beside its
 * pill scrolls the same way.
 */
export function Rows({ children }: { children: readonly ReactNode[] }) {
  const [cut, setCut] = useState<number | null>(null);
  const seen = useRef({ room: 0, all: 0, middles: new Map<number, number>() });
  const settle = () => {
    const { room, all, middles } = seen.current;
    if (room === 0 || all <= room + 1) return;
    // Still inside what it was cut to: that is its own cut, not less room.
    if (cut !== null && room >= cut - 1) return;
    const inside = [...middles.values()].filter((middle) => middle <= room);
    if (inside.length > 1) setCut(Math.max(...inside));
  };
  return (
    <ScrollView
      style={[styles.scroll, cut !== null && { maxHeight: cut }]}
      bounces={false}
      indicatorStyle={scrollbar.indicatorOnPhone}
      keyboardShouldPersistTaps="handled"
      testID="menu-rows"
      onLayout={(event: LayoutChangeEvent) => {
        seen.current.room = event.nativeEvent.layout.height;
        settle();
      }}
      onContentSizeChange={(_width: number, height: number) => {
        seen.current.all = height;
        settle();
      }}
    >
      {children.map((child, index) => (
        <View
          key={index}
          onLayout={(event: LayoutChangeEvent) => {
            const { y, height } = event.nativeEvent.layout;
            if (height < size.controlLarge) return;
            seen.current.middles.set(index, y + height / 2);
            settle();
          }}
        >
          {child}
        </View>
      ))}
    </ScrollView>
  );
}

/**
 * What is in a menu: its rows, scrolling when there are more than fit, with
 * the few done most as `tiles` side by side at its head. A row's own choices
 * (`submenu`) take the rows' place, under a row that leads back.
 */
export function MenuRows({
  entries,
  tiles = [],
  onClose,
}: {
  entries: readonly MenuEntry[];
  tiles?: readonly MenuTile[];
  onClose: () => void;
}) {
  const [path, setPath] = useState<readonly string[]>([]);
  const { shown, open } = listAt(entries, path);
  const rows = menuOrder(shown);
  const from = open.at(-1);
  const select = (entry: MenuAction) => {
    if (entry.disabled) return;
    if (entry.submenu) {
      setPath([...open.map(({ label }) => label), entry.label]);
      return;
    }
    onClose();
    entry.onSelect();
  };
  const head = from ? (
    <Pressable
      key="back"
      {...pressTag("Menu back")}
      accessibilityRole="button"
      accessibilityLabel={`${CONTROL_WORDS.back}, ${from.label}`}
      onPress={() => setPath(path.slice(0, open.length - 1))}
      style={({ pressed }) => [styles.row, pressed && styles.rowHeld]}
    >
      <Symbol name="back" tint={color.textMuted} />
      <View style={styles.words}>
        <Text style={styles.from} numberOfLines={2}>
          {from.label}
        </Text>
      </View>
    </Pressable>
  ) : tiles.length > 0 ? (
    <View key="tiles" style={styles.tiles}>
      {tiles.map((entry) => (
        <Tile key={entry.label} entry={entry} onSelect={() => select(entry)} />
      ))}
    </View>
  ) : null;
  return (
    // Another list starts at its own top.
    <Rows key={from?.label ?? ""}>
      {[
        ...(head ? [head] : []),
        ...(head && rows.length > 0 ? [<Line key="head" />] : []),
        ...rows.map((entry, index) =>
          entry === "separator" ? (
            <Line key={`line-${index}`} />
          ) : (
            <MenuRow
              key={`${index}-${entry.label}`}
              entry={entry}
              onSelect={() => select(entry)}
            />
          ),
        ),
      ]}
    </Rows>
  );
}

const Line = () => <View style={styles.line} />;

/** What every row of a menu is to a press's record and a screen reader. */
const pressOf = (entry: MenuAction, onSelect: () => void) => ({
  ...pressTag(
    entry.track ?? entry.label,
    entry.disabled ? "greyed" : undefined,
  ),
  accessibilityRole: "menuitem" as const,
  accessibilityLabel: entry.detail
    ? `${entry.label}. ${entry.detail}`
    : entry.label,
  accessibilityState: { disabled: entry.disabled, checked: entry.checked },
  onPress: onSelect,
});

const inkOf = (entry: MenuAction) =>
  entry.disabled ? color.textOff : entry.danger ? color.bad : color.text;

function Tile({ entry, onSelect }: { entry: MenuTile; onSelect: () => void }) {
  const ink = inkOf(entry);
  return (
    <Pressable
      {...pressOf(entry, onSelect)}
      style={({ pressed }) => [
        styles.tile,
        pressed && !entry.disabled && styles.rowHeld,
      ]}
    >
      <Symbol name={entry.icon} tint={ink} />
      <Text
        style={[styles.tileWord, { color: ink }]}
        numberOfLines={1}
        maxFontSizeMultiplier={TILE_MAX_SCALE}
      >
        {entry.word}
      </Text>
    </Pressable>
  );
}

/** Four words side by side stop growing where they would be cut. */
const TILE_MAX_SCALE = 1.2;

function MenuRow({
  entry,
  onSelect,
}: {
  entry: MenuAction;
  onSelect: () => void;
}) {
  const ink = inkOf(entry);
  return (
    <Pressable
      {...pressOf(entry, onSelect)}
      style={({ pressed }) => [
        styles.row,
        pressed && !entry.disabled && styles.rowHeld,
      ]}
    >
      {/* Muted unless the row is red or off, as on web (R4Menus; #6681). */}
      <Symbol
        name={entry.icon}
        tint={entry.disabled || entry.danger ? ink : color.textMuted}
      />
      <View style={styles.words}>
        <Text style={[styles.label, { color: ink }]} numberOfLines={2}>
          {entry.label}
        </Text>
        {entry.detail ? (
          <Text style={styles.detail} numberOfLines={1}>
            {entry.detail}
          </Text>
        ) : null}
      </View>
      {entry.checked ? (
        // The chosen row's check is small, in the row's own ink (the
        // text's color on a plain row), as on web (R15Directory's
        // role menu; #6681).
        <Symbol name="check" size="small" tint={ink} />
      ) : entry.submenu ? (
        <Symbol name="open" size="small" tint={color.textMuted} />
      ) : entry.opens ? (
        <Symbol name="opens" size="small" tint={color.textMuted} />
      ) : null}
    </Pressable>
  );
}

const { boxShadow, ...lift } = lifted("onPage");

const styles = StyleSheet.create({
  surface: {
    padding: space[1.5],
    borderRadius: radius.pane,
    borderWidth: 1,
    ...lift,
  },
  shadow: { boxShadow },
  scroll: { flexGrow: 0, flexShrink: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    minHeight: size.controlLarge,
    paddingHorizontal: space[3.5],
    paddingVertical: space[1.5],
    borderRadius: radius.group,
  },
  rowHeld: { backgroundColor: color.fillActive },
  // Grows and shrinks from its own width, so the menu can size to its rows.
  words: { flexGrow: 1, flexShrink: 1 },
  label: { ...text("bodyLarge", "medium") },
  from: { ...text("bodyLarge", "semibold"), color: color.text },
  detail: { ...text("meta"), color: color.textMuted },
  line: {
    height: StyleSheet.hairlineWidth,
    marginVertical: space[1.5],
    marginHorizontal: space[1],
    backgroundColor: color.line,
  },
  tiles: { flexDirection: "row", gap: space[1] },
  tile: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space[1],
    minHeight: size.rowLarge,
    borderRadius: radius.group,
    backgroundColor: color.fillHover,
  },
  tileWord: { ...text("meta", "semibold") },
});

/**
 * The menu's own surface, row and line, for a list that floats like a menu
 * but isn't one: the composer's `@` and `+` list (#6996), the twin of web's,
 * whose rows are web's menu rows.
 */
export const menuParts = {
  surface: styles.surface,
  /** Left off over the dark (`Around`), where it would fall on the thing held. */
  shadow: styles.shadow,
  row: styles.row,
  rowHeld: styles.rowHeld,
  line: styles.line,
};
