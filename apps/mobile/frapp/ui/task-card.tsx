import { type ReactNode, useRef } from "react";
import { Pressable, type PressableProps, StyleSheet, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import type { PaperBox } from "@repo/hooks/paper-box";
import { moreLabel } from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { color, opacity, radius, size, space } from "@repo/theme/phone";
import { TaskCard } from "@repo/ui/phone/task-card";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";
import { useHoverWord } from "@repo/ui/phone/hover-word";
import { type MenuEntry, MoreMenu, useThingMenu } from "@repo/ui/phone/menu";
import { pressState, pressTag } from "@repo/ui/phone/press-name";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";

/** A row of a card's menu, told the card: what it opens is beside it. */
type ToldCard<Row> = Row extends MenuEntry
  ? Omit<Row, "onSelect"> & { onSelect: (card: View | null) => void }
  : never;
export type CardAction = ToldCard<Exclude<MenuEntry, "separator">>;

/** A card's gold button. */
export type CardTake = {
  /** On it: "Claim". */
  word: string;
  /** All it does, for a screen reader: "Claim Set up tables". */
  label: string;
  /** What its press is recorded under. */
  track: string;
  /** Why it can't be pressed now: greyed, and a press says it. */
  unmet: string | null;
  pending: boolean;
  onPress: () => void;
};

/**
 * What waits on somebody, under a finger (`@repo/ui`'s `TaskCard`): a press
 * opens it and a hold is its menu. Its box and its gold button are presses of
 * their own beside the card's and not inside it, so a screen reader finds
 * each.
 */
export function PressedTask({
  track,
  title,
  line,
  label = [title, line].filter(Boolean).join(", "),
  late,
  box,
  symbol,
  lead = symbol ? (
    <Symbol name={symbol} size="large" tint={paper.ink} />
  ) : undefined,
  take,
  end,
  menu,
  more = false,
  current = false,
  onPressIn,
  onHold,
  onOpen,
}: {
  track: string;
  title: string;
  line?: string;
  /** All it says, in one line. */
  label?: string;
  late?: boolean;
  /** Its box, with the press that ticks it, or only drawn. */
  box?: PaperBox | "open" | "done" | "free" | null;
  /** What it is, or whose (`lead`), where there is no box. */
  symbol?: SymbolName;
  lead?: ReactNode;
  take?: CardTake | null;
  end?: ReactNode;
  menu?: readonly (CardAction | "separator")[];
  /** Its menu has a ⋯ on it too. */
  more?: boolean;
  /** The one a link named: a ring round it. */
  current?: boolean;
  onPressIn?: () => void;
  /** A hold, for a card with no menu of its own: a message's. */
  onHold?: () => void;
  onOpen?: () => void;
}) {
  const node = useRef<View>(null);
  const entries = menu?.map((action) =>
    action === "separator"
      ? action
      : { ...action, onSelect: () => action.onSelect(node.current) },
  );
  const thing = useThingMenu(entries, { label: title, box: node });
  // Over all of it, its box and its button among it: a hold is never a press.
  const hold = thing.onLongPress ?? onHold;
  const press = box && typeof box !== "string" ? box : null;
  return (
    <View ref={node} collapsable={false}>
      <Pressable
        {...pressTag(track)}
        // With nothing to open and no menu it is only read.
        accessibilityRole={onOpen || menu ? "button" : undefined}
        accessibilityLabel={label}
        accessibilityState={{
          disabled: onOpen ? undefined : true,
          selected: current || undefined,
        }}
        {...thing.actions}
        onPress={onOpen}
        onPressIn={onPressIn}
        onLongPress={hold}
        style={({ pressed }) => [
          current && styles.current,
          ((pressed && onOpen) || thing.isOpen) && styles.pressed,
        ]}
      >
        <TaskCard
          title={emojiText(title, "title")}
          line={line}
          late={late}
          box={typeof box === "string" ? box : press && boxState(press)}
          lead={lead}
          take={take?.word}
          held={take ? take.unmet !== null || take.pending : undefined}
          end={end}
          corner={more ? "menu" : undefined}
        />
      </Pressable>
      {press ? <BoxPress box={press} onHold={hold} /> : null}
      {take ? <TakePress take={take} onHold={hold} /> : null}
      {more && entries ? (
        <View style={styles.more} pointerEvents="box-none">
          <MoreMenu
            track={`${track}: more`}
            label={moreLabel(title)}
            entries={entries}
          />
        </View>
      ) : null}
      {thing.node}
    </View>
  );
}

/** Whose a task is, on its card's cream end. */
export function TaskFace({ userId, name }: { userId: string; name?: string }) {
  const { avatarFor, avatarTintFor, nameFor } = useMemberDisplayNames();
  return (
    <Face
      size="medium"
      name={name ?? nameFor(userId) ?? null}
      src={avatarFor(userId)}
      tint={avatarTintFor(userId)}
    />
  );
}

/**
 * The press over a card's box: all of its cream end, or the corner of an
 * opened one's; or the whole of a step.
 */
export function BoxPress({
  box,
  over = "side",
  onHold,
}: {
  box: PaperBox;
  onHold?: PressableProps["onLongPress"];
  over?: "side" | "corner" | "row";
}) {
  return (
    <Pressable
      {...pressTag(box.track, pressState(!!box.held, false))}
      accessibilityRole="checkbox"
      accessibilityLabel={box.label}
      accessibilityState={{ checked: box.done, disabled: box.held }}
      disabled={box.held}
      onPress={box.onPress}
      onLongPress={onHold}
      style={[styles.box, REACH[over]]}
    />
  );
}

/** The press over a card's gold button, and the reason a greyed one gives. */
export function TakePress({
  take: { track, label, unmet, pending, onPress },
  onHold,
}: {
  take: CardTake;
  onHold?: PressableProps["onLongPress"];
}) {
  const { anchor, show: say, node: reason } = useHoverWord();
  return (
    <View ref={anchor} collapsable={false} style={styles.take}>
      <Pressable
        {...pressTag(track, pressState(unmet !== null, pending))}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{
          disabled: unmet !== null || pending,
          busy: pending,
        }}
        onPress={() => {
          if (unmet !== null) say(unmet);
          else if (!pending) onPress();
        }}
        onLongPress={onHold}
        style={StyleSheet.absoluteFill}
      />
      {reason}
    </View>
  );
}

/** Cards, one under another. */
export function TaskStack({ children }: { children: ReactNode }) {
  return <View style={styles.stack}>{children}</View>;
}

const boxState = ({ done }: PaperBox) => (done ? "done" : "open");

const styles = StyleSheet.create({
  current: {
    borderRadius: radius.group,
    outlineWidth: 2,
    outlineOffset: 2,
    outlineColor: color.text,
  },
  pressed: { opacity: opacity.pressed },
  box: { position: "absolute", top: 0, left: 0 },
  boxSide: { width: size.taskStub, bottom: 0 },
  boxCorner: { width: size.taskStub, height: size.taskStub },
  boxRow: { right: 0, bottom: 0 },
  // From the button to the card's own edges.
  take: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: size.taskTake + space[6],
  },
  more: {
    position: "absolute",
    top: 0,
    right: space[0.5],
    bottom: 0,
    justifyContent: "center",
  },
  stack: { gap: space[2.5], paddingHorizontal: size.screenInset },
});

const REACH = {
  side: styles.boxSide,
  corner: styles.boxCorner,
  row: styles.boxRow,
} as const;
