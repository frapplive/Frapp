import { type ReactNode, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Note } from "@repo/ui/phone/note";
import { paper } from "@repo/theme/paper";
import { opacity, size, space } from "@repo/theme/phone";
import { emojiText } from "./emoji";
import { type MenuEntry, useThingMenu } from "./menu";
import { pressTag } from "./press-name";
import { Symbol, type SymbolName } from "./symbol";

/** How a note lies: a strip on its own, or a square beside another. */
export type NoteLay = { size: "strip" | "square"; lean?: "left" | "right" };

/** A row of a note's menu, told the note: what it opens is beside it. */
export type NoteAction = Omit<Exclude<MenuEntry, "separator">, "onSelect"> & {
  onSelect: (note: View | null) => void;
};

export type NoteBox = {
  done: boolean;
  label: string;
  track: string;
  onPress: () => void;
};

/**
 * A note under a finger. Its box is a press of its own over the drawing,
 * beside the note's and not inside it, so a screen reader finds both.
 */
export function PressedNote({
  track,
  title,
  line,
  late = false,
  symbol,
  lead,
  box = null,
  lay,
  menu,
  onPressIn,
  onOpen,
}: {
  track: string;
  title: string;
  line: string;
  late?: boolean;
  /** What it is, where there is no box. */
  symbol: SymbolName;
  /** Whose it is, drawn in the symbol's place: a face. */
  lead?: ReactNode;
  box?: NoteBox | null;
  lay: NoteLay;
  /** Its menu. */
  menu?: readonly (NoteAction | "separator")[];
  onPressIn?: () => void;
  onOpen?: () => void;
}) {
  const node = useRef<View>(null);
  const label = `${title}, ${line}`;
  const thing = useThingMenu(
    menu?.map((action) =>
      action === "separator"
        ? action
        : { ...action, onSelect: () => action.onSelect(node.current) },
    ),
    { label: title, box: node },
  );
  return (
    <View ref={node} collapsable={false} style={styles.note}>
      <Pressable
        {...pressTag(track)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !onOpen }}
        {...thing.actions}
        onPress={onOpen}
        onPressIn={onPressIn}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => [
          styles.sheet,
          ((pressed && onOpen) || thing.isOpen) && styles.pressed,
        ]}
      >
        <Note
          title={emojiText(title, "title")}
          line={line}
          late={late}
          box={box ? (box.done ? "done" : "open") : undefined}
          lead={
            lead ?? <Symbol name={symbol} size="large" tint={paper.stampRust} />
          }
          {...lay}
        />
      </Pressable>
      {box ? (
        <Pressable
          {...pressTag(box.track)}
          accessibilityRole="checkbox"
          accessibilityLabel={box.label}
          accessibilityState={{ checked: box.done }}
          onPress={box.onPress}
          style={[styles.box, lay.size === "strip" && styles.boxStrip]}
        />
      ) : null}
      {thing.node}
    </View>
  );
}

/** Notes laid out: one alone is a strip, and more are squares in twos. */
export function NoteGrid({ children }: { children: readonly ReactNode[] }) {
  const rows: ReactNode[][] = [];
  for (let at = 0; at < children.length; at += 2)
    rows.push(children.slice(at, at + 2) as ReactNode[]);
  return (
    <View style={styles.grid}>
      {rows.map((row, at) => (
        <View key={at} style={styles.pair}>
          {row}
          {row.length === 1 && children.length > 1 ? (
            <View style={styles.note} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** By hand: one of a pair is off square, and not always the same one. */
const LEANS = ["left", undefined, undefined, "right"] as const;

/** How the note at `at` of `count` lies. */
export function layOf(at: number, count: number): NoteLay {
  if (count === 1) return { size: "strip" };
  return { size: "square", lean: LEANS[at % LEANS.length] };
}

/** From the note's edges to past its box, a thumb wide. */
const BOX_REACH = size.touch + space[2];

const styles = StyleSheet.create({
  grid: { gap: space[4], paddingHorizontal: size.screenInset },
  pair: { flexDirection: "row", alignItems: "stretch", gap: space[3.5] },
  note: { flex: 1 },
  sheet: { flexGrow: 1 },
  pressed: { opacity: opacity.pressed },
  box: {
    position: "absolute",
    top: 0,
    left: 0,
    width: BOX_REACH,
    height: BOX_REACH,
  },
  boxStrip: { height: "auto", bottom: 0 },
});
