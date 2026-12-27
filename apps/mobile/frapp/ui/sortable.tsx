import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type AccessibilityActionEvent,
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { settingTestId } from "@repo/hooks/settings-search";
import { moreLabel, SORTABLE_WORDS } from "@repo/validation";
import { pressHaptic, selectionHaptic } from "@/lib/haptics";
import {
  agendaDropIndex,
  agendaRowShift,
  type AgendaRowBox,
} from "@/lib/events/agenda-drag";
import {
  color,
  entryText,
  layer,
  motion,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { type MenuEntry, MoreMenu, useThingMenu } from "./menu";
import { entryPaint } from "./field";
import { useAccent, useUi } from "./provider";
import { useScrollLock } from "./screen";
import { Symbol } from "./symbol";
import { SMALL_SYMBOL_REACH } from "./touch";

/**
 * A list a person puts in order (cutover 3B9, #7283; R15Meetings' "The
 * agenda on the phone"), web's `Sortable` (`apps/web/frapp/ui/sortable.tsx`)
 * under the same name: rows in a group, each with a grip. A finger on the
 * grip lifts the row, with a tap you can feel; the rows it passes slide out
 * of its way, and letting go drops it, as Reminders and Notion's phone
 * lists do. The screen holds still while a row is held (`useScrollLock`).
 *
 * A screen reader has no drag: each row offers Move up and Move down, and
 * says where it landed. A row's menu is its "..." and a long press, the same
 * entries web's "..." and right click open.
 *
 * The grip is the six dots before the row by default. Arrange channels
 * draws the three-line handle at the row's end instead (`grip="handle"`,
 * Paul's pick of the drawn handle, 2026-12-11, #7696), where iOS's own
 * reorder control and Slack's sidebar arrange put it.
 *
 * Rows wrap and some carry a meta line, so each row's place is measured
 * (`onLayout`), and where a held row lands is `agendaDropIndex` on those
 * boxes (`lib/events/agenda-drag.ts`), worked on the UI thread.
 */
export interface SortableRow {
  /** Stable across moves: the row's thing's id. */
  key: string;
  /** The row's name for its grip, its moves and its menu: its words. */
  label: string;
  title: string;
  /** One line under the title. */
  meta?: string;
  /** Before the title: a marker, a chip. */
  lead?: ReactNode;
  /** In place of the title: a `Checkbox` whose words are the title. */
  titleControl?: ReactNode;
  /**
   * A heading among the rows (a category over its channels): its title in
   * the label type, and heard as a header, still with its moves.
   */
  heading?: boolean;
  /**
   * The screen reader's moves this row offers, when they aren't simply
   * "not first" and "not last": a list whose rows move in groups
   * (Arrange channels' headings) offers only the moves its `onStep` makes.
   */
  steps?: { up: boolean; down: boolean };
  /** 1 is a sub-item, one step in under the row above. */
  depth?: 0 | 1;
  /** Done or put off: grey, and struck through when `struck`. */
  quiet?: boolean;
  struck?: boolean;
  /** The name of a thing, in a list row's own weight: a stage, not a line of text. */
  strong?: boolean;
  /** The row's menu, by its "..." and a long press. */
  menu?: readonly MenuEntry[];
  /** At the trailing edge: the one action done most (Suggested's Add). */
  trailing?: ReactNode;
  /**
   * Stays where it is and draws no grip, though the list moves: a heading
   * that is not itself a thing to order (the Directory's "No pledge class").
   * Beside rows with the dots it keeps their room, so the titles line up.
   */
  fixed?: boolean;
}

type SortableProps = {
  /** The list's name, for a screen reader: "Agenda items". */
  label: string;
  rows: readonly SortableRow[];
  /** Draw the grips: the person may reorder this list. */
  movable: boolean;
  /** The grips and menus show but wait (a write is out). */
  waiting?: boolean;
  /**
   * A drop: the row at `from` onto `to`'s place. A list that doesn't put
   * the row at `to` (it lands elsewhere, or moves in a group) answers what
   * to say; otherwise the list says "<row>, <to> of <rows>".
   */
  onMove: (from: number, to: number) => string | void;
  /**
   * Move up and Move down, in place of a one-place move: for a list whose
   * rows move in groups. Answers what to say.
   */
  onStep?: (index: number, direction: "up" | "down") => string | null;
  /** After the rows, inside the group: its `AddLine`, a "Show all". */
  children?: ReactNode;
  /**
   * The mark a row is held by: `dots`, the six-dot grip before the row (the
   * default), or `handle`, the three-line handle at its end (Arrange
   * channels, #7696).
   */
  grip?: "dots" | "handle";
};

export function Sortable({
  label,
  rows,
  movable,
  waiting = false,
  onMove,
  onStep,
  children,
  grip = "dots",
}: SortableProps) {
  const lockScroll = useScrollLock();
  // Each row's measured place, the row held, and how far it has been
  // dragged: read on the UI thread.
  const boxes = useSharedValue<AgendaRowBox[]>([]);
  const heldIndex = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const held = useRef(false);
  // The held row's offset goes back to zero only once the list has redrawn
  // in its new order, so it doesn't flash at its old place first.
  const resetPending = useRef(false);
  const order = rows.map((row) => row.key).join("|");
  useLayoutEffect(() => {
    if (!resetPending.current) return;
    resetPending.current = false;
    heldIndex.set(-1);
    dragY.set(0);
  }, [order, heldIndex, dragY]);

  const drop = useCallback(() => {
    held.current = false;
    lockScroll(false);
    heldIndex.set(-1);
    dragY.set(0);
  }, [lockScroll, heldIndex, dragY]);
  // The grips went (the meeting started, a write is out) under a held row,
  // or the list went: give the screen its scrolling back.
  useEffect(() => {
    if ((!movable || waiting) && held.current) drop();
  }, [movable, waiting, drop]);
  useEffect(
    () => () => {
      if (held.current) lockScroll(false);
    },
    [lockScroll],
  );

  const onLift = useCallback(() => {
    pressHaptic();
    held.current = true;
    lockScroll(true);
  }, [lockScroll]);
  const onDrop = useCallback(
    (from: number, to: number) => {
      held.current = false;
      lockScroll(false);
      if (to !== from && rows[from] && rows[to]) {
        const label = rows[from]!.label;
        resetPending.current = true;
        const said = onMove(from, to);
        // A drop the list refuses (a parent onto its own sub-item) leaves
        // the order as it was, so no redraw clears the held row: clear it
        // here, and say nothing moved by saying nothing.
        requestAnimationFrame(() => {
          if (resetPending.current) {
            resetPending.current = false;
            heldIndex.set(-1);
            dragY.set(0);
            return;
          }
          selectionHaptic();
          AccessibilityInfo.announceForAccessibility(
            said || SORTABLE_WORDS.movedTo(label, to + 1, rows.length),
          );
        });
        return;
      }
      heldIndex.set(-1);
      dragY.set(0);
    },
    [rows, onMove, lockScroll, heldIndex, dragY],
  );
  const measure = useCallback(
    (index: number, box: AgendaRowBox) => {
      const next = boxes.get().slice(0, rows.length);
      next[index] = box;
      boxes.set(next);
    },
    [boxes, rows.length],
  );
  const step = (index: number, direction: "up" | "down") => {
    let words: string | null = null;
    if (onStep) {
      words = onStep(index, direction);
    } else {
      const to = direction === "up" ? index - 1 : index + 1;
      if (to < 0 || to >= rows.length) return;
      onMove(index, to);
      words = SORTABLE_WORDS.movedTo(rows[index]!.label, to + 1, rows.length);
    }
    if (words) AccessibilityInfo.announceForAccessibility(words);
  };

  if (rows.length === 0 && !children) return null;
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={label}
      style={styles.group}
    >
      {rows.map((row, index) => (
        <SortableRowView
          key={row.key}
          row={row}
          index={index}
          count={rows.length}
          movable={movable && !row.fixed}
          gripSpace={movable && !!row.fixed && grip === "dots"}
          waiting={waiting}
          grip={grip}
          boxes={boxes}
          heldIndex={heldIndex}
          dragY={dragY}
          onMeasure={measure}
          onLift={onLift}
          onDrop={onDrop}
          onStep={(direction) => step(index, direction)}
        />
      ))}
      {children}
    </View>
  );
}

function SortableRowView({
  row,
  index,
  count,
  movable,
  gripSpace,
  waiting,
  grip,
  boxes,
  heldIndex,
  dragY,
  onMeasure,
  onLift,
  onDrop,
  onStep,
}: {
  row: SortableRow;
  index: number;
  count: number;
  movable: boolean;
  gripSpace: boolean;
  waiting: boolean;
  grip: "dots" | "handle";
  boxes: SharedValue<AgendaRowBox[]>;
  heldIndex: SharedValue<number>;
  dragY: SharedValue<number>;
  onMeasure: (index: number, box: AgendaRowBox) => void;
  onLift: () => void;
  onDrop: (from: number, to: number) => void;
  onStep: (direction: "up" | "down") => void;
}) {
  const { reduceMotion } = useUi();
  const named = row.meta ? `${row.label}, ${row.meta}` : row.label;
  const box = useRef<View>(null);
  const thing = useThingMenu(waiting ? undefined : row.menu, {
    label: named,
    box,
  });
  const lifted = color.held;
  const slide = reduceMotion ? 0 : motion.micro.duration;

  const animated = useAnimatedStyle(() => {
    const held = heldIndex.get();
    if (held === index) {
      return {
        transform: [{ translateY: dragY.get() }],
        zIndex: layer.sticky,
        backgroundColor: lifted,
      };
    }
    const shift =
      held >= 0
        ? agendaRowShift(
            boxes.get(),
            held,
            agendaDropIndex(boxes.get(), held, dragY.get()),
            index,
          )
        : 0;
    return {
      transform: [
        { translateY: held >= 0 ? withTiming(shift, { duration: slide }) : 0 },
      ],
      zIndex: 0,
      // The group's own surface: a row at rest is drawn on it.
      backgroundColor: color.pane,
    };
  });

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .enabled(movable && !waiting)
        .onBegin(() => {
          heldIndex.set(index);
          dragY.set(0);
          runOnJS(onLift)();
        })
        .onUpdate((event) => {
          dragY.set(event.translationY);
        })
        .onFinalize(() => {
          const to = agendaDropIndex(boxes.get(), index, dragY.get());
          runOnJS(onDrop)(index, to);
        }),
    [index, movable, waiting, boxes, heldIndex, dragY, onLift, onDrop],
  );

  // A screen reader's moves first, then the menu's rows.
  const moves =
    movable && !waiting
      ? [
          ...((row.steps ? row.steps.up : index > 0)
            ? [{ name: "moveUp", label: SORTABLE_WORDS.moveUp }]
            : []),
          ...((row.steps ? row.steps.down : index < count - 1)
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

  const words = (
    <View style={styles.words}>
      {row.titleControl ?? (
        <Text
          style={[
            row.heading ? styles.heading : styles.title,
            row.quiet && styles.quiet,
            row.struck && styles.struck,
            row.strong && styles.strong,
          ]}
        >
          {row.title}
        </Text>
      )}
      {row.meta ? <Text style={styles.meta}>{row.meta}</Text> : null}
    </View>
  );

  const trailingGrip = grip === "handle";
  const held = movable ? (
    <GestureDetector gesture={pan}>
      <View
        style={trailingGrip ? styles.handle : styles.grip}
        hitSlop={SMALL_SYMBOL_REACH}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Symbol
          name={trailingGrip ? "handle" : "grip"}
          size="small"
          tint={color.textFaint}
        />
      </View>
    </GestureDetector>
  ) : gripSpace ? (
    <View style={styles.grip} />
  ) : null;

  return (
    <Animated.View
      onLayout={(event) =>
        onMeasure(index, {
          y: event.nativeEvent.layout.y,
          h: event.nativeEvent.layout.height,
        })
      }
      style={[styles.row, index > 0 && styles.ruled, animated]}
    >
      {trailingGrip ? null : held}
      <Pressable
        ref={box}
        // A checkbox in the title takes its own press and is its own stop.
        accessible={!row.titleControl}
        accessibilityLabel={row.titleControl ? undefined : named}
        accessibilityRole={row.heading ? "header" : undefined}
        onLongPress={thing.onLongPress}
        disabled={!thing.onLongPress}
        {...actions}
        style={[
          styles.main,
          ((!movable && !gripSpace) || trailingGrip) && styles.mainInset,
          row.depth === 1 && styles.sub,
        ]}
      >
        {row.lead ? <View style={styles.lead}>{row.lead}</View> : null}
        {words}
      </Pressable>
      {row.trailing || (row.menu && row.menu.length > 0 && !waiting) ? (
        <View style={styles.trailing}>
          {row.trailing}
          {row.menu && row.menu.length > 0 && !waiting ? (
            <MoreMenu
              label={moreLabel(row.label)}
              entries={row.menu}
              size="small"
            />
          ) : null}
        </View>
      ) : null}
      {trailingGrip ? held : null}
      {thing.node}
    </Animated.View>
  );
}

/**
 * The list's last row: a plus and a line to type a new row into
 * (R15Meetings' "Add an item"), web's `AddLine`. Return adds and keeps the
 * keyboard up for the next one. A line that isn't taken (`onAdd` answers
 * false, or its save fails) stays in the field.
 */
export function AddLine({
  label,
  placeholder,
  maxLength,
  disabled = false,
  autoFocus = false,
  ruled = true,
  setting,
  onAdd,
}: {
  /** What the field is for, for a screen reader: "Add an agenda item". */
  label: string;
  /** The row's words: "Add an item". */
  placeholder: string;
  maxLength?: number;
  disabled?: boolean;
  /** Opened by a press that asked to add one: the caret goes to it. */
  autoFocus?: boolean;
  /** A line above it, when rows are above it in the group. */
  ruled?: boolean;
  /** The Settings entry it draws, as a row's (`settingTestId`). */
  setting?: string;
  /** Whether it was taken: a promise for one that waits on the save. */
  onAdd: (text: string) => boolean | Promise<boolean>;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const accent = useAccent();
  const submit = () => {
    if (saving) return;
    const done = (taken: boolean) => {
      // What is typed while it saves is the next one.
      if (taken) setValue((now) => (now === value ? "" : now));
      setSaving(false);
    };
    const taken = onAdd(value);
    if (typeof taken === "boolean") return done(taken);
    setSaving(true);
    void taken.then(done);
  };
  return (
    <View
      testID={setting ? settingTestId(setting) : undefined}
      style={[styles.add, ruled && styles.ruled]}
    >
      <Symbol name="plus" size="small" tint={color.textMuted} />
      <TextInput
        accessibilityLabel={label}
        autoFocus={autoFocus}
        value={value}
        onChangeText={setValue}
        editable={!disabled}
        placeholder={placeholder}
        {...entryPaint(accent)}
        // The row's words, not a field's hint: muted, as the board draws it.
        placeholderTextColor={color.textMuted}
        maxLength={maxLength}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={submit}
        style={styles.addField}
      />
    </View>
  );
}

/**
 * A quiet last row that opens the rest of a folded list (R7Phones 5's
 * "Show all 5"), or folds it again.
 */
export function ShowAllLine({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.showAll,
        styles.ruled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.showAllText}>{label}</Text>
    </Pressable>
  );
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
  ruled: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: size.row,
  },
  grip: {
    width: size.icon,
    marginLeft: space[2],
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space[3],
    paddingLeft: space[2],
    paddingRight: space[2],
    paddingVertical: space[2],
  },
  mainInset: { paddingLeft: size.controlInset },
  // The three-line handle at the row's end, a full touch target wide.
  handle: {
    width: size.touch,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  sub: { marginLeft: space[6] },
  lead: { minHeight: text("bodyLarge").lineHeight, justifyContent: "center" },
  // Level with a taller lead (a face, a stage's bar); a line that wraps
  // starts beside it.
  words: {
    flex: 1,
    alignSelf: "stretch",
    justifyContent: "center",
    gap: space[0.5],
  },
  title: { ...text("bodyLarge"), color: color.text },
  heading: { ...text("label", "semibold"), color: color.textMuted },
  quiet: { color: color.textMuted },
  strong: text("bodyLarge", "semibold"),
  struck: { textDecorationLine: "line-through" },
  meta: { ...text("meta"), color: color.textMuted },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    paddingRight: space[1],
  },
  add: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingLeft: size.controlInset,
    paddingRight: size.controlInset,
  },
  addField: {
    flex: 1,
    ...entryText("bodyLarge"),
    color: color.text,
    paddingVertical: space[2],
  },
  showAll: {
    minHeight: size.rowCompact,
    justifyContent: "center",
    paddingHorizontal: size.controlInset,
  },
  showAllText: { ...text("meta", "semibold"), color: color.textMuted },
  pressed: { backgroundColor: color.fillHover },
});
