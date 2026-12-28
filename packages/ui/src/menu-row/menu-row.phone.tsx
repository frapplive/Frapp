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
import { emojiText } from "../emoji/emoji.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";
import { UnreadDot } from "../unread/unread.phone";
import { menuRowLook } from "./menu-row.look";
import {
  menuRowEnds,
  menuRowPicks,
  type MenuRowSaid,
  type MenuRowSteps,
  type MenuRowTint,
  type MenuRowWorn,
  type OptionSaid,
  type RowSaid,
} from "./menu-row.model";

const look = phoneLook(menuRowLook);
type Picks = Parameters<typeof look>[1];
/** Every row here is one a finger presses. */
const ui = (part: Parameters<typeof look>[0], picks?: Picks) =>
  look(part, { ...picks, by: "touch" });

/** What a row wears, for a list that floats like a menu but isn't one. */
export function menuRow(
  said: MenuRowWorn = {},
): Pick<PressableProps, "testID" | "style"> {
  const { row, live } = menuRowPicks(said);
  return {
    testID: ui("row").testID,
    style: ({ pressed }) =>
      ui("row", { ...row, press: pressed ? live.press : undefined }).style,
  };
}

/**
 * The same in a sheet, whose rows are as wide as it is: `inset` is how far in
 * its words start.
 */
export const sheetRow = (
  inset: number,
): Pick<PressableProps, "testID" | "style"> => ({
  testID: ui("row").testID,
  style: ({ pressed }) => [
    ui("row", { tall: "sheet", press: pressed ? "row" : undefined }).style,
    styles.wide,
    { paddingLeft: inset, paddingRight: inset },
  ],
});

/** What is in a menu's row: its symbol, its words, and what is at its end. */
export const MenuRowBody = (said: MenuRowSaid & MenuRowSteps & MenuRowTint) => (
  <Body {...said} />
);

/**
 * What is in a picker's row: the same, with a count, and any lead or none.
 * Beside its pill it `reads` what a choice means whole.
 */
export const OptionBody = (said: OptionSaid & Drawn) => <Body {...said} />;

type Drawn = MenuRowTint & { reads?: boolean };

function Body({ reads = false, tint, ...said }: RowSaid & Drawn) {
  const { icon, mark, label, wordmark, detail, hint, after, unread, count } =
    said;
  const picks = menuRowPicks(said);
  const { color: ink } = colorsOf(ui("row", picks.row));
  const symbol = ui("symbol", picks.symbol);
  const words = ui("label", picks.label);
  const many = ui("count", { ask: said.countTone });
  const end = ui("end");
  const late = ui("late");
  return (
    <>
      {said.lead}
      {mark || icon ? (
        <View {...symbol}>
          {mark ??
            (icon && <Symbol name={icon} tint={colorsOf(symbol).color} />)}
        </View>
      ) : null}
      <View {...ui("words")}>
        <Text
          {...words}
          style={[words.style, { color: said.disabled ? ink : (tint ?? ink) }]}
          numberOfLines={2}
        >
          {wordmark ?? emojiText(label, "bodyLarge")}
        </Text>
        {detail ? (
          <Text {...ui("detail")} numberOfLines={reads ? undefined : 1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {count === undefined ? null : (
        <Text {...many} style={[many.style, styles.figure]}>
          {count}
        </Text>
      )}
      {hint ? <Text {...ui("hint")}>{hint}</Text> : null}
      {said.late ? (
        <View {...late}>
          <Symbol name="problem" size="small" tint={colorsOf(late).color} />
        </View>
      ) : null}
      {after ? (
        <Text {...ui("after")} numberOfLines={1}>
          {after}
        </Text>
      ) : null}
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
      {said.keepsRoom && !said.checked ? <View {...ui("room")} /> : null}
    </>
  );
}

/** The line between two groups of rows. */
export const MenuLine = () => (
  <View {...ui("line")}>
    <View {...ui("rule")} />
  </View>
);

/** A heading over a run of rows. In a sheet it starts where they do. */
export const MenuHeading = ({
  inset,
  children,
}: {
  inset?: number;
  children: string;
}) => {
  const { testID, style } = ui("heading");
  const at = inset === undefined ? null : { paddingLeft: inset };
  return (
    <Text
      testID={testID}
      accessibilityRole="header"
      style={[style, at]}
      numberOfLines={1}
    >
      {children}
    </Text>
  );
};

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
 * pill scrolls the same way, and so does a list whose rows change as they are
 * typed for, which keeps the keyboard up wherever it is touched (`typing`).
 */
export function MenuRowList({
  typing = false,
  children,
}: {
  typing?: boolean;
  children: readonly ReactNode[];
}) {
  const [cut, setCut] = useState<number | null>(null);
  const seen = useRef({ room: 0, all: 0, heights: [] as number[] });
  const settle = () => {
    const { room, all, heights } = seen.current;
    if (room === 0 || all <= room + 1) return;
    // Still inside what it was cut to: that is its own cut, not less room.
    if (cut !== null && room >= cut - 1) return;
    // Each row stands on the one before, so its middle is told by heights.
    let top = 0;
    const inside: number[] = [];
    for (const height of heights.slice(0, children.length)) {
      const middle = top + height / 2;
      if (height >= size.controlLarge && middle <= room) inside.push(middle);
      top += height;
    }
    if (inside.length > 1) setCut(Math.max(...inside));
  };
  // Other rows are measured in all the room there is, then cut again.
  const again = () => (cut === null ? settle() : setCut(null));
  return (
    <ScrollView
      style={[styles.scroll, cut !== null && { maxHeight: cut }]}
      bounces={false}
      indicatorStyle={scrollbar.indicatorOnPhone}
      keyboardShouldPersistTaps={typing ? "always" : "handled"}
      testID="menu-rows"
      onLayout={(event: LayoutChangeEvent) => {
        seen.current.room = event.nativeEvent.layout.height;
        settle();
      }}
      onContentSizeChange={(_width: number, height: number) => {
        if (height === seen.current.all) return;
        seen.current.all = height;
        again();
      }}
    >
      {children.map((child, index) => (
        <View
          key={index}
          onLayout={(event: LayoutChangeEvent) => {
            const { height } = event.nativeEvent.layout;
            const { heights } = seen.current;
            if (height === heights[index]) return;
            heights[index] = height;
            again();
          }}
        >
          {child}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  wide: { borderRadius: 0 },
  figure: { fontVariant: ["tabular-nums"] },
});
