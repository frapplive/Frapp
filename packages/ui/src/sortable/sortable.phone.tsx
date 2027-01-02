import { size, space } from "@repo/theme/phone";
import { moreLabel, SORTABLE_WORDS } from "@repo/validation";
import { useRef } from "react";
import {
  type AccessibilityActionEvent,
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useDragList, useDragRow } from "../drag-list/drag-list.phone";
import { useOwnInset } from "../edge/edge.phone";
import { groupLook } from "../group/group.look";
import { colorsOf, phoneLook } from "../look/phone";
import { MoreMenu, useThingMenu } from "../menu/menu.phone";
import { Symbol } from "../symbol/symbol.phone";
import { SMALL_SYMBOL_REACH } from "../touch/touch.phone";
import { sortableLook } from "./sortable.look";
import {
  sortablePicks,
  type SortableProps,
  type SortableRowSaid,
} from "./sortable.model";

const ui = phoneLook(sortableLook);
const group = phoneLook(groupLook);

export type SortableRow = SortableRowSaid & {
  /** One line under the title. */
  meta?: string;
  /**
   * A heading among the rows (a category over its channels): heard as a
   * header, still with its moves.
   */
  heading?: boolean;
};

/**
 * What a row is held by: `dots`, the grip before it, or `handle`, the
 * three-line handle at its end.
 */
type Grip = "dots" | "handle";

/**
 * A list a person puts in order. A screen reader has no drag: each row offers
 * Move up and Move down, and says where it landed. A row's menu is its "..."
 * and a long press.
 */
export function Sortable({
  label,
  track = label,
  rows,
  movable,
  waiting = false,
  onMove,
  onMoveGroup,
  onStep,
  children,
  grip = "dots",
}: SortableProps<SortableRow> & {
  grip?: Grip;
  /**
   * A heading dragged takes the rows under it along: its group, by the
   * heading's index, to its place among the headings that move. Answers as
   * `onMove` does.
   */
  onMoveGroup?: SortableProps<SortableRow>["onMove"];
}) {
  const marginHorizontal = useOwnInset(size.screenInset);
  const landed = (from: number, to: number, count = rows.length) =>
    SORTABLE_WORDS.movedTo(rows[from]!.label, to + 1, count);
  const moves = (row: SortableRow) => row.heading && !row.fixed;
  const { card, cardStyle, ...drag } = useDragList({
    list: track,
    rows: rows.map((row) => ({
      key: row.key,
      head: !row.heading ? undefined : moves(row) ? "moves" : "stays",
    })),
    enabled: movable && !waiting,
    onMove: (from, to) => onMove(from, to) ?? landed(from, to),
    onMoveGroup:
      onMoveGroup &&
      ((from, to) =>
        onMoveGroup(from, to) ?? landed(from, to, rows.filter(moves).length)),
  });
  const step = (index: number, direction: "up" | "down") => {
    let words: string | false;
    if (onStep) {
      words = onStep(index, direction);
    } else {
      const to = direction === "up" ? index - 1 : index + 1;
      if (to < 0 || to >= rows.length) return;
      words = onMove(index, to) ?? landed(index, to);
    }
    drag.stepped(index, words !== false);
    if (words) AccessibilityInfo.announceForAccessibility(words);
  };

  if (rows.length === 0 && !children) return null;
  const surface = group("group", { by: "touch" });
  return (
    <Animated.View
      ref={card}
      testID={surface.testID}
      accessibilityRole="list"
      accessibilityLabel={label}
      style={[surface.style, { marginHorizontal }, cardStyle]}
    >
      {rows.map((row, index) => (
        <SortableRowView
          key={row.key}
          row={row}
          index={index}
          count={rows.length}
          movable={movable}
          waiting={waiting}
          grip={grip}
          drag={drag}
          onStep={(direction) => step(index, direction)}
        />
      ))}
      {children}
    </Animated.View>
  );
}

function SortableRowView({
  row,
  index,
  count,
  movable: listMoves,
  waiting,
  grip,
  drag,
  onStep,
}: {
  row: SortableRow;
  index: number;
  count: number;
  movable: boolean;
  waiting: boolean;
  grip: Grip;
  drag: Omit<ReturnType<typeof useDragList>, "card" | "cardStyle">;
  onStep: (direction: "up" | "down") => void;
}) {
  const named = row.meta ? `${row.label}, ${row.meta}` : row.label;
  const box = useRef<View>(null);
  const menu = row.menu?.length && !waiting ? row.menu : undefined;
  const thing = useThingMenu(menu, { label: named, box });
  const movable = listMoves && !row.fixed;
  const { style, pan, onLayout } = useDragRow(drag, index, movable);
  const folded = drag.folded(index);

  // A screen reader's moves first, then the menu's rows.
  const can = row.steps ?? { up: index > 0, down: index < count - 1 };
  const moves =
    movable && !waiting
      ? [
          ...(can.up ? [{ name: "moveUp", label: SORTABLE_WORDS.moveUp }] : []),
          ...(can.down
            ? [{ name: "moveDown", label: SORTABLE_WORDS.moveDown }]
            : []),
        ]
      : [];
  const actions = {
    accessibilityActions: [...moves, ...thing.actions.accessibilityActions],
    onAccessibilityAction: (event: AccessibilityActionEvent) => {
      const name = event.nativeEvent.actionName;
      if (name === "moveUp") onStep("up");
      else if (name === "moveDown") onStep("down");
      else thing.actions.onAccessibilityAction(event);
    },
  };

  const atEnd = grip === "handle";
  const mark = ui("grip", { grip: atEnd ? "handle" : undefined });
  const before = atEnd ? null : styles.before;
  const held = movable ? (
    <GestureDetector gesture={pan}>
      <View
        testID={mark.testID}
        style={[mark.style, before]}
        hitSlop={SMALL_SYMBOL_REACH}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Symbol
          name={atEnd ? "handle" : "grip"}
          size="small"
          tint={colorsOf(mark).color}
        />
      </View>
    </GestureDetector>
  ) : listMoves && !atEnd ? (
    // Its words line up with the others'.
    <View testID={mark.testID} style={[mark.style, before]} />
  ) : null;

  const ends = Boolean(row.trailing || menu);
  const picks = sortablePicks(row, {
    first: atEnd || held === null,
    last: !ends && !(atEnd && held),
  });
  const line = ui("row");
  const main = ui("main", picks.main);
  return (
    <Animated.View
      testID={line.testID}
      onLayout={onLayout}
      style={[line.style, index > 0 && group("rule").style, style]}
    >
      {atEnd ? null : held}
      {row.depth === 1 ? <View {...ui("step")} /> : null}
      <Pressable
        ref={box}
        testID={main.testID}
        // A checkbox in the title takes its own press and is its own stop.
        accessible={!row.titleControl}
        accessibilityLabel={row.titleControl ? undefined : named}
        accessibilityRole={row.heading ? "header" : undefined}
        onLongPress={thing.onLongPress}
        disabled={!thing.onLongPress}
        {...actions}
        style={main.style}
      >
        {row.lead ? (
          <View {...ui("lead", { by: "touch" })}>{row.lead}</View>
        ) : null}
        <View {...ui("words")}>
          {row.titleControl ?? (
            <Text
              {...ui("title", {
                ...picks.title,
                by: "touch",
                as: row.heading ? "heading" : undefined,
              })}
            >
              {row.title}
              {folded ? <Text {...ui("count")}>{`  ${folded}`}</Text> : null}
            </Text>
          )}
          {row.meta ? <Text {...ui("meta")}>{row.meta}</Text> : null}
        </View>
      </Pressable>
      {ends ? (
        <View {...ui("end", { by: "touch" })}>
          {row.trailing}
          {menu ? (
            <MoreMenu
              label={moreLabel(row.label)}
              entries={menu}
              size="small"
            />
          ) : null}
        </View>
      ) : null}
      {atEnd ? held : null}
      {thing.node}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  before: { marginLeft: space[1] },
});
