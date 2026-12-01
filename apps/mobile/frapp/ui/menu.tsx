import { type ReactNode, useCallback, useMemo, useState } from "react";
import {
  type GestureResponderEvent,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FRAPP_UI_COPY } from "@repo/validation";
import { pressHaptic } from "@/lib/haptics";
import { color, elevation, motion, radius, size, space, text } from "../theme";
import { Layer } from "./layer";
import { Symbol, type SymbolName } from "./symbol";

export type MenuItem = {
  key: string;
  label: string;
  /** Every row has a symbol (principle 15). */
  symbol: SymbolName;
  onPress: () => void;
  /** Destructive: red, and sorted last under a line. */
  danger?: boolean;
  /** Starts a new group: a line is drawn above this row. */
  line?: boolean;
};

/** Where a menu opens: the point of the press, in window coordinates. */
export type MenuPoint = { x: number; y: number };

type MenuProps = {
  /** Open at this point, or closed when `null`. */
  at: MenuPoint | null;
  items: readonly MenuItem[];
  onClose: () => void;
};

/** The rows in drawing order: destructive rows last, whatever order they came in. */
export function menuOrder(items: readonly MenuItem[]): MenuItem[] {
  return [
    ...items.filter((item) => !item.danger),
    ...items.filter((item) => item.danger),
  ];
}

/**
 * Where the menu's top left corner goes: at the press, pulled back inside
 * the window's insets so no row is cut off.
 */
export function menuPosition(
  at: MenuPoint,
  menu: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; bottom: number; side: number },
): { left: number; top: number } {
  const left = Math.min(
    Math.max(at.x, inset.side),
    Math.max(inset.side, frame.width - inset.side - menu.width),
  );
  const top = Math.min(
    Math.max(at.y, inset.top),
    Math.max(inset.top, frame.height - inset.bottom - menu.height),
  );
  return { left, top };
}

/**
 * The phone's one menu: a short solid list, a symbol on every row, the
 * common actions first and the destructive ones last under a line. A long
 * press opens it and so does a More button, with the same rows; the phone
 * has no other menu and never the system's action sheet (rulebook § 9). It
 * is web's right-click menu, solid as drawn (Paul, 2026-12-01).
 */
export function Menu({ at, items, onClose }: MenuProps) {
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  const rows = useMemo(() => menuOrder(items), [items]);
  if (!at) return null;
  const place = menuPosition(at, { width: size.menu, height }, frame, {
    top: insets.top + space[2],
    bottom: insets.bottom + space[2],
    side: size.screenInset,
  });
  const firstDanger = rows.findIndex((item) => item.danger);
  return (
    <Layer onBack={onClose}>
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={FRAPP_UI_COPY.close}
        onPress={onClose}
      />
      <Animated.View
        entering={FadeIn.duration(motion.micro.duration)}
        exiting={FadeOut.duration(motion.micro.duration)}
        style={[styles.menu, place]}
        accessibilityRole="menu"
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        onLayout={(event: LayoutChangeEvent) =>
          setHeight(event.nativeEvent.layout.height)
        }
      >
        {rows.map((item, index) => (
          <View key={item.key}>
            {index > 0 && (item.line || index === firstDanger) ? (
              <View style={styles.line} />
            ) : null}
            <Pressable
              accessibilityRole="menuitem"
              accessibilityLabel={item.label}
              onPress={() => {
                onClose();
                item.onPress();
              }}
              style={({ pressed }) => [styles.row, pressed && styles.rowHeld]}
            >
              <Symbol
                name={item.symbol}
                tint={item.danger ? color.bad : color.text}
              />
              <Text
                style={[styles.label, item.danger && styles.danger]}
                numberOfLines={1}
              >
                {item.label}
              </Text>
            </Pressable>
          </View>
        ))}
      </Animated.View>
    </Layer>
  );
}

/**
 * A menu's state for one thing: `openAt` from a long press or a More
 * button's press, and the props to hand `Menu`.
 */
export function useMenu(): {
  at: MenuPoint | null;
  openAt: (event: GestureResponderEvent) => void;
  close: () => void;
} {
  const [at, setAt] = useState<MenuPoint | null>(null);
  const openAt = useCallback((event: GestureResponderEvent) => {
    setAt({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  }, []);
  const close = useCallback(() => setAt(null), []);
  return { at, openAt, close };
}

type LongPressProps = {
  /** The same rows the thing's More button opens. */
  items: readonly MenuItem[];
  /** A plain press: open the thing. */
  onPress?: () => void;
  /** What the thing is, for a screen reader. */
  label: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/**
 * Anything with actions: a press opens it, and a long press opens its menu
 * at the finger, with a tap you can feel (P7.4). The menu is a shortcut,
 * never the only way in, so the thing's own page or More button reaches the
 * same rows.
 */
export function LongPress({
  items,
  onPress,
  label,
  style,
  children,
}: LongPressProps) {
  const menu = useMenu();
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityActions={menuOrder(items).map((item) => ({
          name: item.key,
          label: item.label,
        }))}
        onAccessibilityAction={(event) =>
          items
            .find((item) => item.key === event.nativeEvent.actionName)
            ?.onPress()
        }
        onPress={onPress}
        onLongPress={(event) => {
          pressHaptic();
          menu.openAt(event);
        }}
        style={({ pressed }) => [style, pressed && styles.held]}
      >
        {children}
      </Pressable>
      <Menu at={menu.at} items={items} onClose={menu.close} />
    </>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: "absolute",
    width: size.menu,
    padding: space[1.5],
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
    ...elevation("float"),
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    minHeight: size.controlLarge,
    paddingHorizontal: space[3.5],
    borderRadius: radius.group,
  },
  rowHeld: { backgroundColor: color.fillActive },
  label: { flex: 1, ...text("bodyLarge", "medium"), color: color.text },
  danger: { color: color.bad },
  line: {
    height: StyleSheet.hairlineWidth,
    marginVertical: space[1.5],
    marginHorizontal: space[1],
    backgroundColor: color.line,
  },
  held: { backgroundColor: color.fillHover },
});
