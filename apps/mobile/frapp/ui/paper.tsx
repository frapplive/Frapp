import { type ReactNode, useRef } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import type { PaperBox } from "@repo/hooks/paper-box";
import { color, opacity, radius, size, space } from "@repo/theme/phone";
import { type MenuEntry, useThingMenu } from "./menu";
import { pressState, pressTag } from "./press-name";

/** A row of a paper's menu, told the paper: what it opens is beside it. */
export type PaperAction = Omit<Exclude<MenuEntry, "separator">, "onSelect"> & {
  onSelect: (paper: View | null) => void;
};

/**
 * Something cut from paper under a finger (a note, a line of a pad):
 * a press opens it and a hold is its menu. What else there is to press on it
 * is `over`: a press of its own beside the paper's and not inside it, so a
 * screen reader finds both.
 */
export function PressedPaper({
  track,
  title,
  label = title,
  menu,
  current = false,
  onPressIn,
  onOpen,
  over,
  style,
  children,
}: {
  track: string;
  /** Its name, for its menu. */
  title: string;
  /** All it says, in one line. */
  label?: string;
  menu?: readonly (PaperAction | "separator")[];
  /** The one a link named: a ring round it. */
  current?: boolean;
  onPressIn?: () => void;
  onOpen?: () => void;
  over?: ReactNode;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const node = useRef<View>(null);
  const thing = useThingMenu(
    menu?.map((action) =>
      action === "separator"
        ? action
        : { ...action, onSelect: () => action.onSelect(node.current) },
    ),
    { label: title, box: node },
  );
  return (
    <View ref={node} collapsable={false} style={style}>
      <Pressable
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{
          disabled: !onOpen,
          selected: current || undefined,
        }}
        {...thing.actions}
        onPress={onOpen}
        onPressIn={onPressIn}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          styles.sheet,
          current && styles.current,
          ((pressed && onOpen) || thing.isOpen) && styles.pressed,
        ]}
      >
        {children}
      </Pressable>
      {over}
      {thing.node}
    </View>
  );
}

/**
 * The press over a box drawn on paper: its corner, all down its side, or the
 * whole of its row.
 */
export function BoxPress({
  box,
  over = "side",
}: {
  box: PaperBox;
  over?: "corner" | "side" | "row";
}) {
  return (
    <Pressable
      {...pressTag(box.track, pressState(!!box.held, false))}
      accessibilityRole="checkbox"
      accessibilityLabel={box.label}
      accessibilityState={{ checked: box.done, disabled: box.held }}
      disabled={box.held}
      onPress={box.onPress}
      style={[styles.box, REACH[over]]}
    />
  );
}

/**
 * Paper laid out: one alone has the whole width, and more are in twos, or one
 * under another as `strips`.
 */
export function PaperGrid({
  strips = false,
  children,
}: {
  strips?: boolean;
  children: readonly ReactNode[];
}) {
  const across = strips ? 1 : 2;
  const rows: ReactNode[][] = [];
  for (let at = 0; at < children.length; at += across)
    rows.push(children.slice(at, at + across));
  return (
    <View style={styles.grid}>
      {rows.map((row, at) => (
        <View key={at} style={styles.pair}>
          {row}
          {row.length < across && children.length > 1 ? (
            <View style={styles.one} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** From the paper's edges to past its box, a thumb wide. */
const BOX_REACH = size.touch + space[2];

const styles = StyleSheet.create({
  sheet: { flexGrow: 1 },
  current: {
    borderRadius: radius.group,
    outlineWidth: 2,
    outlineOffset: 2,
    outlineColor: color.text,
  },
  pressed: { opacity: opacity.pressed },
  box: { position: "absolute", top: 0, left: 0 },
  boxCorner: { width: BOX_REACH, height: BOX_REACH },
  boxSide: { width: BOX_REACH, bottom: 0 },
  boxRow: { right: 0, bottom: 0 },
  grid: { gap: space[4], paddingHorizontal: size.screenInset },
  pair: { flexDirection: "row", alignItems: "stretch", gap: space[3.5] },
  one: { flex: 1 },
});

const REACH = {
  corner: styles.boxCorner,
  side: styles.boxSide,
  row: styles.boxRow,
} as const;
