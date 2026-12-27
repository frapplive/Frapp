import {
  type ReactNode,
  type RefObject,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CONTROL_WORDS, menuOrder } from "@repo/validation";
import { pressHaptic } from "@repo/ui/phone/haptics";
import { color, motion, size, space } from "@repo/theme/phone";
import { Around } from "./around";
import {
  BESIDE_GAP,
  besideTop,
  type Box,
  openBeside,
  opensOver,
} from "./beside";
import { IconButton } from "@repo/ui/phone/icon-button";
import type { PhoneControlSize } from "@repo/ui/control-size";
import { useGrow } from "./grow";
import { Layer } from "@repo/ui/phone/layer";
import {
  type MenuAction,
  type MenuEntry,
  menuParts,
  MenuRows,
} from "./menu-rows";
import { pressTag } from "@repo/ui/phone/press-name";
import type { SymbolName } from "@repo/ui/phone/symbol";

export type { MenuAction, MenuEntry };

/**
 * Where a menu opens: the point of the press, in window coordinates, and the
 * thing pressed when it could be measured. `held` when it was held down
 * rather than tapped: what is around it goes dark.
 */
export type MenuPoint = { x: number; y: number; thing?: Box; held?: boolean };

/** Whether the menu hangs from its point or stands on it. */
export type MenuSide = "below" | "above";

/**
 * Where the menu's top left corner goes: at the press, pulled back inside
 * the window's insets so no row is cut off. `above` stands it on the point
 * instead, for a control at the foot of the screen (the composer's plus),
 * so the menu opens upward over it and never under the keyboard. A menu for
 * a thing held opens under or over that thing, never on it, so what is about
 * to be hidden or deleted can still be read.
 */
export function menuPosition(
  at: MenuPoint,
  menu: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; bottom: number; side: number },
  side: MenuSide = "below",
): { left: number; top: number } {
  const left = Math.min(
    Math.max(at.x, inset.side),
    Math.max(inset.side, frame.width - inset.side - menu.width),
  );
  if (at.thing) {
    const floor = frame.height - inset.bottom;
    const over = side === "above";
    return {
      left,
      top: besideTop(at.thing, menu.height, inset.top, floor, over),
    };
  }
  const y = side === "above" ? at.y - menu.height : at.y;
  const top = Math.min(
    Math.max(y, inset.top),
    Math.max(inset.top, frame.height - inset.bottom - menu.height),
  );
  return { left, top };
}

type MenuProps = {
  /** Open at this point, or closed when `null`. */
  at: MenuPoint | null;
  entries: readonly MenuEntry[];
  onClose: () => void;
  /** `above` opens it upward from `at` (`menuPosition`). */
  side?: MenuSide;
  /** Its middle under the thing's: a page's name, in the middle of the top. */
  centered?: boolean;
  /** What the menu is, for a screen reader: "Add to the message". */
  label?: string;
};

/**
 * The phone's menu: a short solid list, a symbol on every row, the common
 * actions first and the destructive ones last under a line (R9bPhones, "The
 * menu"). A More button opens it and so does a long press, with the same
 * rows; the phone never shows the system's action sheet. It
 * is web's right-click menu, solid as drawn (Paul, 2026-12-01).
 */
export function Menu({ at, ...menu }: MenuProps) {
  return at ? <OpenMenu at={at} {...menu} /> : null;
}

/** How tall the longest list a row of it opens stands, about. */
const longestStep = (entries: readonly MenuEntry[]): number =>
  Math.max(
    0,
    ...entries.map((entry) =>
      entry === "separator" || !entry.submenu
        ? 0
        : (entry.submenu.length + 1) * size.controlLarge,
    ),
  );

/** How few rows a thing's menu may show before it covers the thing. */
const FEWEST_ROWS = 5;

/**
 * How tall a menu stands beside its thing: no taller than there is room for
 * on its better side, so the thing's name stays in view and the last rows
 * scroll. A thing that leaves room for hardly any is covered.
 */
export function heightBeside(
  thing: Pick<Box, "y" | "height">,
  height: number,
  ceiling: number,
  floor: number,
): number {
  const room = Math.max(
    thing.y - BESIDE_GAP - ceiling,
    floor - (thing.y + thing.height + BESIDE_GAP),
  );
  return room < FEWEST_ROWS * size.controlLarge
    ? height
    : Math.min(height, room);
}

function OpenMenu({
  at,
  entries,
  onClose,
  side = "below",
  centered = false,
  label,
}: Omit<MenuProps, "at"> & { at: MenuPoint }) {
  const frame = useWindowDimensions();
  const inset = useMenuInset();
  const grow = useGrow(true);
  const [width, setWidth] = useState<number>(size.menu);
  // As tall as it opened: a row's own choices grow or shrink it from the
  // edge it opened on, and never move it to another side.
  const [height, setHeight] = useState(0);
  const middle =
    centered && at.thing ? at.thing.x + at.thing.width / 2 : undefined;
  const from = middle ?? at.x;
  const floor = frame.height - inset.bottom;
  const standing = (natural: number) =>
    at.thing ? heightBeside(at.thing, natural, inset.top, floor) : natural;
  const tall = standing(height);
  const over =
    side === "above" ||
    (at.thing !== undefined &&
      opensOver(
        at.thing,
        standing(Math.max(height, longestStep(entries))),
        inset.top,
        floor,
      ));
  const { left, top } = menuPosition(
    middle === undefined ? at : { ...at, x: middle - width / 2 },
    { width, height: tall },
    frame,
    inset,
    over ? "above" : "below",
  );
  const foot = top + tall;
  const place = over
    ? { bottom: frame.height - foot, maxHeight: foot - inset.top }
    : { top, maxHeight: floor - top };
  // It grows from the corner nearest the point it opened at.
  const origin = {
    transformOrigin: [
      Math.min(Math.max(from - left, 0), width),
      // Where it landed, not where it was asked to: a menu pushed up off
      // the screen's foot grows from its bottom edge, at the finger.
      top < at.y ? tall : 0,
      0,
    ],
  };
  return (
    <Layer onBack={onClose}>
      {at.held && at.thing ? <Around thing={at.thing} /> : null}
      <Pressable
        {...pressTag("Close menu")}
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={CONTROL_WORDS.close}
        onPress={onClose}
      />
      <Animated.View
        exiting={FadeOut.duration(motion.micro.duration)}
        style={[
          menuParts.surface,
          !at.held && menuParts.shadow,
          styles.menu,
          // As wide as its longest row needs, from the boards' width up to
          // the screen's, so a real label ("Pin for the chapter") is never
          // cut short.
          { maxWidth: frame.width - inset.side - inset.side, left },
          // Laid out at its own height before its place is known.
          height === 0 ? { top } : place,
          origin,
          grow,
        ]}
        accessibilityRole="menu"
        accessibilityLabel={label}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        onLayout={(event: LayoutChangeEvent) => {
          const { layout } = event.nativeEvent;
          setWidth(layout.width);
          setHeight((before) => before || layout.height);
        }}
      >
        <MenuRows entries={entries} onClose={onClose} />
      </Animated.View>
    </Layer>
  );
}

/** How near the screen's edges a menu comes. */
export function useMenuInset() {
  const insets = useSafeAreaInsets();
  return {
    top: insets.top + space[2],
    bottom: insets.bottom + space[2],
    side: size.screenInset,
  };
}

/**
 * A menu's state for one thing: `openAt` from a press (with the thing, or its
 * button, which the menu then stays clear of) or, with `held`, from a long
 * press, and the props to hand `Menu`. The keyboard goes first
 * (`openBeside`), so no row opens behind it.
 */
export function useMenu(): {
  at: MenuPoint | null;
  openAt: (
    event: GestureResponderEvent,
    thing?: View | null,
    held?: boolean,
  ) => void;
  close: () => void;
} {
  const [at, setAt] = useState<MenuPoint | null>(null);
  const openAt = useCallback(
    (event: GestureResponderEvent, thing?: View | null, held = false) => {
      const press = {
        x: event.nativeEvent.pageX,
        y: event.nativeEvent.pageY,
        held,
      };
      openBeside(thing ?? null, (box) =>
        setAt(box.height > 0 ? { ...press, thing: box } : press),
      );
    },
    [],
  );
  const close = useCallback(() => setAt(null), []);
  return { at, openAt, close };
}

type MoreMenuProps = {
  /** Named for its thing: `moreLabel("Calendar")` is "More for Calendar". */
  label: string;
  entries: readonly MenuEntry[];
  /** `glass` over a photo or the first screens, `paper` and `card` on a card. */
  surface?: "glass" | "plain" | "paper" | "card";
  /** `large` (44) on its own; `small` (32) at the end of a row. */
  size?: PhoneControlSize;
  /**
   * The button's symbol: "..." unless the menu is a page's settings, whose
   * button is the gear (your Profile, Paul 2026-12-14: "That should be a
   * settings icon instead of a ... icon").
   */
  symbol?: Extract<SymbolName, "more" | "settings">;
  /** Its recorded name (#8313); "More" unless the page names it. */
  track?: string;
  /** `above` stands the menu on the dots, for a "..." low on the screen. */
  side?: MenuSide;
};

/**
 * The "..." of a header or a row, with its menu: the visible way in to the
 * list a long press also opens, under its button. The only place a "..." is
 * drawn. An empty list draws nothing: a control that does nothing is never shown.
 */
export function MoreMenu({
  label,
  entries,
  surface = "plain",
  size: step = "large",
  symbol = "more",
  track = "More",
  side,
}: MoreMenuProps) {
  const menu = useMenu();
  const button = useRef<View>(null);
  if (entries.length === 0) return null;
  return (
    <>
      <View ref={button} collapsable={false}>
        <IconButton
          symbol={symbol}
          label={label}
          track={track}
          surface={surface}
          size={step}
          held={menu.at !== null}
          onPress={(event) => menu.openAt(event, button.current)}
        />
      </View>
      <Menu at={menu.at} entries={entries} onClose={menu.close} side={side} />
    </>
  );
}

/** A row, or each choice it opens, named for both. */
const stepsOf = (row: MenuAction): MenuAction[] =>
  row.submenu
    ? row.submenu.flatMap((entry) =>
        entry === "separator" || entry.disabled
          ? []
          : [{ ...entry, label: `${row.label}: ${entry.label}` }],
      )
    : [row];

/**
 * A thing's menu, wired once for everything that has one (`LongPress`, a
 * `Row`): the long press that opens it with a tap you can feel, the same
 * entries as a screen reader's actions, and the menu itself to draw.
 * It opens beside the thing's `box`, or at the finger where it hands none.
 */
export function useThingMenu(
  entries: readonly MenuEntry[] | undefined,
  {
    label,
    box,
  }: {
    label: string;
    /** The thing's own view, so its menu opens beside it and not over it. */
    box?: RefObject<View | null>;
  },
): {
  /** Whether there is anything to open. */
  has: boolean;
  onLongPress: ((event: GestureResponderEvent) => void) | undefined;
  /** Opens it on a tap: a row's `more` button, or a row that is its menu (`tapsMenu`). */
  open: (event: GestureResponderEvent) => void;
  /** The menu is open from a tap. One held has the dark around it instead. */
  isOpen: boolean;
  /** Spread on the thing's pressable. */
  actions: {
    accessibilityActions: { name: string; label: string }[];
    onAccessibilityAction: (event: AccessibilityActionEvent) => void;
  };
  /** Drawn beside the thing. */
  node: ReactNode;
} {
  const { at, openAt, close } = useMenu();
  const usable = useMemo(
    () =>
      entries
        ? menuOrder(entries).flatMap((entry) =>
            entry === "separator" || entry.disabled ? [] : stepsOf(entry),
          )
        : [],
    [entries],
  );
  // A row that can't be done right now is still shown, greyed, so the menu
  // opens for it; a screen reader is offered only what can be done.
  const has = Boolean(entries?.some((entry) => entry !== "separator"));
  return {
    has,
    onLongPress: has
      ? (event) => {
          pressHaptic();
          openAt(event, box?.current, true);
        }
      : undefined,
    open: (event) => openAt(event, box?.current),
    isOpen: at !== null && !at.held,
    actions: {
      // Named by place, not by words: two rows may read the same.
      accessibilityActions: usable.map((entry, index) => ({
        name: String(index),
        label: entry.label,
      })),
      onAccessibilityAction: (event) =>
        usable[Number(event.nativeEvent.actionName)]?.onSelect(),
    },
    node:
      entries && has ? (
        <Menu at={at} entries={entries} onClose={close} label={label} />
      ) : null,
  };
}

type LongPressProps = {
  /** The same entries the thing's More button opens. */
  entries: readonly MenuEntry[];
  /** A plain press: open the thing. */
  onPress?: () => void;
  /** A finger has landed on it (`Row`'s `onPressIn`). */
  onPressIn?: () => void;
  /** What the thing is, for a screen reader. */
  label: string;
  /** Its recorded name (#8313): its label is the thing's own words, so never that. */
  track?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/**
 * Anything with actions: a press opens it, and a long press opens its menu
 * with a tap you can feel. The menu is a shortcut, never the only
 * way in, so the thing's own page or More button reaches the same rows.
 */
export function LongPress({
  entries,
  onPress,
  onPressIn,
  label,
  track,
  style,
  children,
}: LongPressProps) {
  const box = useRef<View>(null);
  const menu = useThingMenu(entries, { label, box });
  return (
    <>
      <Pressable
        ref={box}
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...menu.actions}
        onPress={onPress}
        onPressIn={onPressIn}
        onLongPress={menu.onLongPress}
        style={({ pressed }) => [style, pressed && styles.held]}
      >
        {children}
      </Pressable>
      {menu.node}
    </>
  );
}

const styles = StyleSheet.create({
  menu: { position: "absolute", minWidth: size.menu },
  held: { backgroundColor: color.fillHover },
});
