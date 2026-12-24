import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  Keyboard,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CONTROL_WORDS, menuOrder } from "@repo/validation";
import { pressHaptic } from "@/lib/haptics";
import {
  color,
  composerAnatomy,
  lifted,
  motion,
  radius,
  scrollbar,
  sendCorner,
  size,
  space,
  text,
} from "../theme";
import { besideTop, type Box } from "./beside";
import { IconButton } from "./button";
import type { ControlSize } from "./control-size";
import { useGrow } from "./grow";
import { Layer } from "./layer";
import { pressTag } from "./press-name";
import { Sheet } from "./sheet";
import { Symbol, type SymbolName } from "./symbol";
import { touchReach } from "./touch";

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
       * built at runtime. Fixed wording needs none (`press-name.ts`).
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
    };

type MenuAction = Exclude<MenuEntry, "separator">;

/**
 * Where a menu opens: the point of the press, in window coordinates, and the
 * thing held there when it could be measured.
 */
export type MenuPoint = { x: number; y: number; thing?: Box };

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

/** A menu's rows, the same in the floating menu and in a sheet. */
function Rows({
  entries,
  onClose,
  roomy = false,
}: {
  entries: readonly MenuEntry[];
  onClose: () => void;
  /** In a sheet the rows are a step taller and wider apart (R6Phones). */
  roomy?: boolean;
}) {
  const rows = useMemo(() => menuOrder(entries), [entries]);
  return (
    <>
      {rows.map((entry, index) => {
        if (entry === "separator") {
          return <View key={`line-${index}`} style={styles.line} />;
        }
        const ink = entry.disabled
          ? color.textOff
          : entry.danger
            ? color.bad
            : color.text;
        return (
          <Pressable
            key={`${index}-${entry.label}`}
            {...pressTag(
              entry.track ?? entry.label,
              entry.disabled ? "greyed" : undefined,
            )}
            accessibilityRole="menuitem"
            accessibilityLabel={
              entry.detail ? `${entry.label}. ${entry.detail}` : entry.label
            }
            accessibilityState={{
              disabled: entry.disabled,
              checked: entry.checked,
            }}
            onPress={() => {
              if (entry.disabled) return;
              onClose();
              entry.onSelect();
            }}
            style={({ pressed }) => [
              styles.row,
              roomy && styles.rowRoomy,
              pressed && !entry.disabled && styles.rowHeld,
            ]}
          >
            {/* Muted unless the row is red or off, in a menu or a sheet,
                as on web (R4Menus; #6681). */}
            <Symbol
              name={entry.icon}
              tint={entry.disabled || entry.danger ? ink : color.textMuted}
            />
            <View style={styles.words}>
              <Text style={[styles.label, { color: ink }]} numberOfLines={1}>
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
              // text's colour on a plain row), as on web (R15Directory's
              // role menu; #6681).
              <Symbol name="check" size="small" tint={ink} />
            ) : entry.opens ? (
              <Symbol name="opens" size="small" tint={color.textMuted} />
            ) : null}
          </Pressable>
        );
      })}
    </>
  );
}

type MenuProps = {
  /** Open at this point, or closed when `null`. */
  at: MenuPoint | null;
  entries: readonly MenuEntry[];
  onClose: () => void;
  /** `above` opens it upward from `at` (`menuPosition`). */
  side?: MenuSide;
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
/**
 * Where a field's plus opens its menu: upward from the plus's top left
 * corner, so the menu stands over it and the field, never under the
 * keyboard. With the keyboard up the menu waits for it to go and measures
 * the plus where it then sits: the menu takes the screen, the keyboard drops
 * and the field falls to the foot, and a menu placed first was left floating
 * over a gap (Paul, 2026-12-14, Dev Log). iMessage and Slack put the
 * keyboard away for their plus too. The chat composer's plus and Ask's use
 * it.
 */
export function useMenuOverKeyboard() {
  const button = useRef<View>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const waits = useRef(false);
  const measure = (fallback?: MenuPoint) => {
    const view = button.current;
    if (view && typeof view.measureInWindow === "function") {
      view.measureInWindow((x, y) => setAt({ x, y }));
    } else if (fallback) {
      setAt(fallback);
    }
  };
  const open = (event: GestureResponderEvent) => {
    if (Keyboard.isVisible()) {
      waits.current = true;
      Keyboard.dismiss();
      return;
    }
    measure({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  };
  // The keyboard is down: open a menu that waited for it, or move an open
  // one to where the plus now sits, a frame on so the field has settled.
  const keyboardDown = useEffectEvent(() => {
    if (!waits.current && at === null) return;
    waits.current = false;
    requestAnimationFrame(() => measure());
  });
  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidHide", () =>
      keyboardDown(),
    );
    return () => subscription.remove();
  }, []);
  return {
    /** The plus's own view, measured for where the menu opens. */
    button,
    at,
    open,
    close: () => {
      waits.current = false;
      setAt(null);
    },
  };
}

/**
 * A field's round plus, the chat composer's and Ask's: a press opens what
 * it holds (a menu over it, or the GIF picker). `button` is where a menu
 * measures it from (`useMenuOverKeyboard`).
 */
export function FieldPlus({
  button,
  label,
  open,
  onPress,
  testID,
}: {
  button?: RefObject<View | null>;
  label: string;
  /** What it opened is showing: it stays held. */
  open: boolean;
  onPress: (event: GestureResponderEvent) => void;
  testID: string;
}) {
  return (
    <View ref={button} collapsable={false} testID={testID}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        hitSlop={PLUS_REACH}
        onPress={onPress}
        style={({ pressed }) => [
          styles.plus,
          (pressed || open) && styles.plusHeld,
        ]}
      >
        <Symbol name={composerAnatomy.glyph.plus} tint={color.textMuted} />
      </Pressable>
    </View>
  );
}

const PLUS_REACH = touchReach(composerAnatomy.control, {
  width: composerAnatomy.control,
});

export function Menu({
  at,
  entries,
  onClose,
  side = "below",
  label,
}: MenuProps) {
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const grow = useGrow(at !== null);
  const [box, setBox] = useState<{ width: number; height: number }>({
    width: size.menu,
    height: 0,
  });
  if (!at) return null;
  const place = menuPosition(
    at,
    box,
    frame,
    {
      top: insets.top + space[2],
      bottom: insets.bottom + space[2],
      side: size.screenInset,
    },
    side,
  );
  // As wide as its longest row needs, from the boards' width up to the
  // screen's, so a real label ("Pin for the chapter") is never cut short.
  const widest = frame.width - size.screenInset - size.screenInset;
  // It grows from the corner nearest the point it opened at.
  const origin = {
    transformOrigin: [
      Math.min(Math.max(at.x - place.left, 0), box.width),
      // Where it landed, not where it was asked to: a menu pushed up off
      // the screen's foot grows from its bottom edge, at the finger.
      place.top < at.y ? box.height : 0,
      0,
    ],
  };
  return (
    <Layer onBack={onClose}>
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
          styles.surface,
          styles.menu,
          { maxWidth: widest },
          place,
          origin,
          grow,
        ]}
        accessibilityRole="menu"
        accessibilityLabel={label}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        onLayout={(event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          setBox({ width, height });
        }}
      >
        <Rows entries={entries} onClose={onClose} />
        {/* TEMPORARY, for one emulator run of #9010: more views to take away
            as the menu closes, so a walk over them is caught at it. */}
        {Array.from({ length: 300 }, (_, index) => (
          <View
            key={`probe-${index}`}
            collapsable={false}
            importantForAccessibility="no"
            style={{ position: "absolute", width: 1, height: 1 }}
          />
        ))}
      </Animated.View>
    </Layer>
  );
}

type MenuSheetProps = {
  open: boolean;
  entries: readonly MenuEntry[];
  onClose: () => void;
  /**
   * The thing the menu is for, at the head of the sheet: a file's row, a
   * message's reactions (R4Phones2, R6Phones).
   */
  head?: ReactNode;
  /**
   * In the head's place, where the rows are one row's own choices: what is
   * being chosen, with the glass X beside it ("Remind me", where web opens a
   * submenu).
   */
  title?: string;
  /** What the sheet is, for a screen reader: the thing's name. */
  label: string;
  /** Its recorded name (#8313), when its title or label is built at runtime. */
  track?: string;
  /** How tall the sheet stands (`Sheet`'s `height`). */
  height?: "fit" | "short";
};

/**
 * The same menu as a short sheet headed by its thing: what a long press
 * opens on something that should stay in view while its actions are read (a
 * file, a message). A long list scrolls, with the rare rows a scroll away.
 */
export function MenuSheet({
  open,
  entries,
  onClose,
  head,
  title,
  label,
  track,
  height = "fit",
}: MenuSheetProps) {
  return (
    <Sheet
      scrolls={false}
      edge="flush"
      open={open}
      onClose={onClose}
      title={title}
      label={label}
      track={track}
      height={height}
    >
      {title ? null : <View style={styles.sheetHead}>{head}</View>}
      <ScrollView
        accessibilityRole="menu"
        indicatorStyle={scrollbar.indicatorOnPhone}
      >
        <Rows entries={entries} onClose={onClose} roomy />
      </ScrollView>
    </Sheet>
  );
}

/**
 * A menu's state for one thing: `openAt` from a long press (with the thing
 * held, or the button, which the menu then stays clear of), and the props to hand `Menu`.
 */
export function useMenu(): {
  at: MenuPoint | null;
  openAt: (event: GestureResponderEvent, thing?: View | null) => void;
  close: () => void;
} {
  const [at, setAt] = useState<MenuPoint | null>(null);
  const openAt = useCallback(
    (event: GestureResponderEvent, thing?: View | null) => {
      const press = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
      if (typeof thing?.measureInWindow !== "function") return setAt(press);
      thing.measureInWindow((x, y, width, height) =>
        setAt(
          height > 0 ? { ...press, thing: { x, y, width, height } } : press,
        ),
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
  /**
   * `glass` in a header, over content; `inGlass` inside a floating header's round glass;
   * `plain` on a row or a pane (`IconButton`'s surfaces).
   */
  surface?: "glass" | "plain" | "inGlass";
  /** `large` (44) on its own; `small` (32) at the end of a row. */
  size?: ControlSize;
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

/**
 * A thing's menu, wired once for everything that has one (`LongPress`, a
 * `Row`): the long press that opens it with a tap you can feel, the same
 * entries as a screen reader's actions, and the menu itself to draw.
 *
 * With `head` the menu opens as a sheet headed by the thing, which stays in
 * view; without it, as the short menu beside the thing's `box`, or at the
 * finger where it hands none.
 */
export function useThingMenu(
  entries: readonly MenuEntry[] | undefined,
  {
    label,
    head,
    box,
  }: {
    label: string;
    head?: ReactNode;
    /** The thing's own view, so its menu opens beside it and not over it. */
    box?: RefObject<View | null>;
  },
): {
  /** Whether there is anything to open. */
  has: boolean;
  onLongPress: ((event: GestureResponderEvent) => void) | undefined;
  /** Opens the menu where a visible More button was pressed (a row's `more`). */
  open: (event: GestureResponderEvent) => void;
  /** The menu is open. */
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
        ? menuOrder(entries).filter(
            (entry): entry is MenuAction =>
              entry !== "separator" && !entry.disabled,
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
          openAt(event, box?.current);
        }
      : undefined,
    open: (event) => openAt(event),
    isOpen: at !== null,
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
      !entries || !has ? null : head ? (
        <MenuSheet
          track="menu: label"
          open={at !== null}
          entries={entries}
          onClose={close}
          head={head}
          label={label}
        />
      ) : (
        <Menu at={at} entries={entries} onClose={close} />
      ),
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
  /**
   * The thing itself, to head a sheet. With it the long press opens the
   * menu as a sheet and the thing stays in view; without it, as the short
   * menu beside the thing.
   */
  head?: ReactNode;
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
  head,
  style,
  children,
}: LongPressProps) {
  const box = useRef<View>(null);
  const menu = useThingMenu(entries, { label, head, box });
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
        style={({ pressed }) => [
          style,
          (pressed || menu.isOpen) && styles.held,
        ]}
      >
        {children}
      </Pressable>
      {menu.node}
    </>
  );
}

const styles = StyleSheet.create({
  plus: {
    width: composerAnatomy.control,
    height: composerAnatomy.control,
    borderRadius: sendCorner(composerAnatomy.control),
    alignItems: "center",
    justifyContent: "center",
  },
  plusHeld: { backgroundColor: color.fillActive },
  surface: {
    padding: space[1.5],
    borderRadius: radius.pane,
    borderWidth: 1,
    ...lifted("onPage"),
  },
  menu: {
    position: "absolute",
    minWidth: size.menu,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    minHeight: size.controlLarge,
    paddingHorizontal: space[3.5],
    paddingVertical: space[1.5],
    borderRadius: radius.group,
  },
  rowRoomy: {
    gap: space[4],
    minHeight: size.row,
    // A sheet's rows start at the sheet's one edge, under its head (#6706).
    paddingHorizontal: size.screenInset,
    borderRadius: 0,
  },
  rowHeld: { backgroundColor: color.fillActive },
  // Grows and shrinks from its own width, so the menu can size to its rows.
  words: { flexGrow: 1, flexShrink: 1 },
  label: { ...text("bodyLarge", "medium") },
  detail: { ...text("meta"), color: color.textMuted },
  line: {
    height: StyleSheet.hairlineWidth,
    marginVertical: space[1.5],
    marginHorizontal: space[1],
    backgroundColor: color.line,
  },
  sheetHead: {
    paddingTop: space[1],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  held: { backgroundColor: color.fillHover },
});

/**
 * The menu's own surface, row and line, for a list that floats like a menu
 * but isn't one: the composer's `@` and `+` list (#6996), the twin of web's,
 * whose rows are web's menu rows.
 */
export const menuParts = {
  surface: styles.surface,
  row: styles.row,
  rowHeld: styles.rowHeld,
  line: styles.line,
};
