import { scrollbar, size } from "@repo/theme/phone";
import { type ReactNode, useRef, useState } from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";
import { UnreadDot } from "../unread/unread.phone";
import { menuRowLook } from "./menu-row.look";
import {
  menuRowEnds,
  menuRowPicks,
  type MenuRowSaid,
  type MenuRowSteps,
} from "./menu-row.model";

const look = phoneLook(menuRowLook);
type Picks = Parameters<typeof look>[1];
/** Every row here is one a finger presses. */
const ui = (part: Parameters<typeof look>[0], picks?: Picks) =>
  look(part, { ...picks, by: "touch" });

/** What a row wears, for a list that floats like a menu but isn't one. */
export function menuRow(
  said: Pick<MenuRowSaid, "danger" | "disabled"> = {},
): Pick<PressableProps, "testID" | "style"> {
  const { row, live } = menuRowPicks(said);
  return {
    testID: ui("row").testID,
    style: ({ pressed }) =>
      ui("row", { ...row, press: pressed ? live.press : undefined }).style,
  };
}

/** What is in a menu's row: its symbol, its words, and what is at its end. */
export function MenuRowBody(said: MenuRowSaid & MenuRowSteps) {
  const { label, detail, hint, unread } = said;
  const picks = menuRowPicks(said);
  const { color: ink } = colorsOf(ui("row", picks.row));
  const symbol = ui("symbol", picks.symbol);
  const words = ui("label", picks.label);
  const end = ui("end");
  return (
    <>
      <View {...symbol}>
        {said.mark ?? <Symbol name={said.icon} tint={colorsOf(symbol).color} />}
      </View>
      <View {...ui("words")}>
        <Text
          {...words}
          style={[words.style, { color: ink }]}
          numberOfLines={2}
        >
          {label}
        </Text>
        {detail ? (
          <Text {...ui("detail")} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {hint ? <Text {...ui("hint")}>{hint}</Text> : null}
      {unread ? <UnreadDot /> : null}
      {menuRowEnds(said).map((name) =>
        name === "check" ? (
          <Symbol key={name} name={name} size="small" tint={ink} />
        ) : (
          <View key={name} {...end}>
            <Symbol name={name} size="small" tint={colorsOf(end).color} />
          </View>
        ),
      )}
    </>
  );
}

/** The line between two groups of rows. */
export const MenuLine = () => (
  <View {...ui("line")}>
    <View {...ui("rule")} />
  </View>
);

/** A heading over a run of rows. */
export const MenuHeading = ({ children }: { children: string }) => (
  <Text {...ui("heading")} numberOfLines={1}>
    {children}
  </Text>
);

/** Four words side by side stop growing where they would be cut. */
const TILE_MAX_SCALE = 1.2;

/** The few done most, side by side at a menu's head. */
export const MenuTiles = ({ children }: { children: ReactNode }) => (
  <View {...ui("tiles")}>{children}</View>
);

/** One of them: its symbol over one word. */
export function MenuTile({
  icon,
  word,
  danger,
  disabled,
  ...press
}: Pick<MenuRowSaid, "danger" | "disabled"> & {
  icon: SymbolName;
  word: string;
} & Omit<PressableProps, "style" | "children" | "testID" | "disabled">) {
  const { row, live } = menuRowPicks({ danger, disabled });
  const rest = ui("tile", row);
  const { color: ink } = colorsOf(rest);
  const words = ui("tileWord");
  return (
    <Pressable
      {...press}
      testID={rest.testID}
      style={({ pressed }) =>
        ui("tile", {
          ...row,
          press: pressed && live.press ? "tile" : undefined,
        }).style
      }
    >
      <Symbol name={icon} tint={ink} />
      <Text
        {...words}
        style={[words.style, { color: ink }]}
        numberOfLines={1}
        maxFontSizeMultiplier={TILE_MAX_SCALE}
      >
        {word}
      </Text>
    </Pressable>
  );
}

/**
 * A list that scrolls when there is more in it than room. It is cut through
 * the middle of a row then, since one that ended between two would look whole
 * and hide that there is more, Delete most often. A picker's list beside its
 * pill scrolls the same way.
 */
export function MenuRowList({ children }: { children: readonly ReactNode[] }) {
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

const styles = StyleSheet.create({ scroll: { flexGrow: 0, flexShrink: 1 } });
