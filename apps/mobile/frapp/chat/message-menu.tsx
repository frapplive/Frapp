import {
  createContext,
  type ReactNode,
  type Ref,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
} from "react";
import {
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeOut,
  ReduceMotion,
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated";
import {
  isDangerRow,
  MESSAGE_MENU_ROW_LABELS,
  type MessageMenuRowId,
  messageMenuRows,
} from "@repo/chat-core/message-menu";
import {
  CHAT_PICKER_WORDS,
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
} from "@repo/validation";
import { useQuickReactions } from "@/lib/chat/emoji-choices";
import {
  color,
  curve,
  motion,
  radius,
  size,
  space,
  text,
} from "@repo/theme/phone";
import { Held } from "@repo/ui/phone/held";
import type { Box } from "@repo/ui/phone/popover";
import { Emoji } from "@repo/ui/phone/emoji";
import { floatPanel, useGrow } from "@repo/ui/phone/float";
import { Layer } from "@repo/ui/phone/layer";
import { useMenuInset } from "@repo/ui/phone/menu";
import { type MenuEntry, MenuRows, type MenuTile } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { useAccent, useUi } from "@repo/ui/phone/around";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { HELD_AIR, HELD_GAP, heldPlace } from "./held-place";
import { useConversationRoom } from "./screen-channel";

/** Each row's symbol on the phone: web's Lucide glyph of the same meaning. */
const ROW_SYMBOL: Record<MessageMenuRowId, SymbolName> = {
  edit: "edit",
  reply: "reply",
  replyInThread: "thread",
  copyText: "copy",
  copyImage: "copy",
  savePhotos: "download",
  closePoll: "lock",
  closeSignup: "lock",
  closeForm: "lock",
  closeFindTime: "lock",
  flag: "tag",
  mention: "mention",
  pin: "pin",
  unpin: "unpin",
  remindMe: "remind",
  addToAgenda: "addToAgenda",
  markUnread: "markUnread",
  favoriteGif: "star",
  unfavoriteGif: "unstar",
  forward: "forward",
  copyLink: "link",
  removePreview: "unlink",
  report: "report",
  timeOut: "timeOut",
  mute: "mute",
  block: "block",
  delete: "delete",
};

/**
 * What each row does on the phone. A row whose screen hasn't landed in the
 * new chat yet has no handler and isn't drawn, so no dead row ships (#6978;
 * which rows wait, and for what: `useMessageActions`).
 */
export type MessageMenuHandlers = Partial<Record<MessageMenuRowId, () => void>>;

/** The four done most, side by side at the menu's head, in a word each. */
const TILE_WORDS: Partial<Record<MessageMenuRowId, string>> = {
  edit: MESSAGE_MENU_WORDS.edit,
  reply: MESSAGE_MENU_WORDS.reply,
  replyInThread: MESSAGE_MENU_WORDS.tileThread,
  forward: MESSAGE_MENU_WORDS.forward,
  copyText: MESSAGE_MENU_WORDS.tileCopy,
};

/** Fewer than this read better as rows. */
const LEAST_TILES = 3;

/**
 * A message's menu: the order web's has (`messageMenuRows`), with the words
 * both apps share. The four done most are tiles, the rest rows, with web's
 * More's among them. What is done about someone (Report, Time out, Mute,
 * Block) opens from one row, so none is pressed by a slip while reading down
 * the list, and Delete is last, in red. Forward is the one placed apart from
 * web: among the first, right after Reply in thread (`forwardIn`, #7028).
 */
export function messageMenuEntries(
  rows: ReturnType<typeof messageMenuRows>,
  on: MessageMenuHandlers,
  {
    labels = {},
    submenus = {},
  }: {
    /**
     * A row whose words depend on the message: Save to Photos' count (#7567),
     * Block's name.
     */
    labels?: Partial<Record<MessageMenuRowId, string>>;
    /** The rows that open choices of their own: Flag, Remind me. */
    submenus?: Partial<Record<MessageMenuRowId, readonly MenuEntry[]>>;
  } = {},
): { tiles: MenuTile[]; entries: MenuEntry[] } {
  const rowOf = (id: MessageMenuRowId) => {
    const submenu = submenus[id];
    const onSelect = on[id] ?? (submenu ? noop : undefined);
    return onSelect
      ? [
          {
            label: labels[id] ?? MESSAGE_MENU_ROW_LABELS[id],
            track: `message-menu: ${id}`,
            icon: ROW_SYMBOL[id],
            onSelect,
            submenu,
            danger: isDangerRow(id),
          },
        ]
      : [];
  };
  const tiles = rows.main.flatMap((id) => {
    const word = TILE_WORDS[id];
    return word ? rowOf(id).map((row) => ({ ...row, word })) : [];
  });
  const tiled = tiles.length >= LEAST_TILES;
  const common = [
    ...rows.main.filter((id) => !tiled || !TILE_WORDS[id]),
    ...rows.rare,
  ].flatMap(rowOf);
  const about = rows.last.filter((id) => id !== "delete" && on[id]);
  const aboutRows = about.flatMap(rowOf);
  const last: MenuEntry[] = [
    ...(aboutRows.length > 1
      ? [
          {
            label: MESSAGE_MENU_WORDS.about({
              timeOut: about.includes("timeOut"),
              mute: about.includes("mute"),
              block: about.includes("block"),
            }),
            track: "message-menu: about them",
            icon: "report" as const,
            onSelect: noop,
            submenu: aboutRows,
          },
        ]
      : aboutRows),
    ...(rows.last.includes("delete") ? rowOf("delete") : []),
  ];
  return {
    tiles: tiled ? tiles : [],
    entries:
      common.length > 0 && last.length > 0
        ? [...common, "separator", ...last]
        : [...common, ...last],
  };
}

const noop = () => undefined;

type Reactions = {
  /** Which of the quick emoji the viewer has already reacted with. */
  mine: (emoji: string) => boolean;
  onReact: (emoji: string) => void;
  onMore: () => void;
};

type MessageMenuProps = {
  /** Where the message is in the window. */
  message: Box;
  /** The conversation's place while it is held (`HeldConversation`). */
  shift: SharedValue<number>;
  tiles: readonly MenuTile[];
  entries: readonly MenuEntry[];
  /**
   * The reactions, where the member may react here; `null` where they can't
   * (a read-only channel, the audit log), as web hides its toolbar's.
   */
  reactions: Reactions | null;
  /** The message is on the screen's trailing side: Bubbles' own. */
  trailing?: boolean;
  /** Measured, and starting to show. */
  onShown?: () => void;
  onClose: () => void;
};

/**
 * What a message held down opens (#6978, #9165): the message stays where it
 * was being read, with the rest of the screen dark, its reactions right over
 * it and its menu right under it, as iMessage's and WhatsApp's stand. The
 * reactions are up to six of the member's most used emoji (or the four
 * defaults), each one press, then the picker. A tap outside, Android's back
 * or a screen reader's escape closes it.
 */
export function MessageMenu({
  message: row,
  shift,
  tiles,
  entries,
  reactions,
  trailing = false,
  onShown,
  onClose,
}: MessageMenuProps) {
  const { reduceMotion } = useUi();
  const frame = useWindowDimensions();
  const inset = useMenuInset();
  const message = {
    ...row,
    y: row.y - HELD_AIR,
    height: row.height + HELD_AIR + HELD_AIR,
  };
  const { top: seen } = useConversationRoom();
  // As tall as it opened: a row's own choices change it, never the message's
  // place.
  const [menu, setMenu] = useState<number | null>(null);
  const isMeasured = menu !== null;
  const grow = useGrow(isMeasured);
  const shown = useEffectEvent(() => onShown?.());
  useEffect(() => {
    if (isMeasured) shown();
  }, [isMeasured]);
  const floor = frame.height - inset.bottom;
  const place = heldPlace(message, {
    over: reactions ? REACTIONS + HELD_GAP : 0,
    menu: menu ?? 0,
    ceiling: inset.top,
    seen,
    floor,
  });
  const moved = menu === null ? 0 : place.shift;
  useEffect(() => {
    const go = (to: number) =>
      shift.set(
        reduceMotion
          ? to
          : withTiming(to, {
              duration: motion.standard.duration,
              easing: Easing.bezier(...curve.out),
              reduceMotion: ReduceMotion.Never,
            }),
      );
    go(moved);
    return () => go(0);
  }, [moved, reduceMotion, shift]);
  // The hole in the dark goes with the message.
  const behind = useDerivedValue(() => shift.get() - moved);
  const follows = useAnimatedStyle(() => ({
    transform: [{ translateY: behind.get() }],
  }));
  const under = place.top + place.height + HELD_GAP;
  const side = trailing ? { right: inset.side } : { left: inset.side };
  const corner = trailing ? "right" : "left";
  return (
    <Layer onBack={onClose}>
      <Animated.View
        style={[StyleSheet.absoluteFill, follows]}
        pointerEvents="none"
      >
        <Held
          thing={
            menu === null
              ? message
              : { ...message, y: place.top, height: place.height }
          }
        />
      </Animated.View>
      <Pressable
        {...pressTag("Close menu")}
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={CONTROL_WORDS.close}
        onPress={onClose}
      />
      <View
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
      >
        {reactions ? (
          <Animated.View
            exiting={FadeOut.duration(motion.micro.duration)}
            style={[
              floatPanel({ casts: false, rows: false }).style,
              styles.reactions,
              side,
              { top: place.top - HELD_GAP - REACTIONS },
              { transformOrigin: `${corner} bottom` },
              grow,
            ]}
          >
            <QuickReactions
              {...reactions}
              onReact={(emoji) => {
                onClose();
                reactions.onReact(emoji);
              }}
              onMore={() => {
                onClose();
                reactions.onMore();
              }}
            />
          </Animated.View>
        ) : null}
        <Animated.View
          exiting={FadeOut.duration(motion.micro.duration)}
          style={[
            floatPanel({ casts: false }).style,
            styles.menu,
            side,
            {
              top: under,
              maxWidth: frame.width - inset.side - inset.side,
              maxHeight: menu === null ? floor - inset.top : floor - under,
              transformOrigin: `${corner} top`,
            },
            grow,
          ]}
          accessibilityRole="menu"
          accessibilityLabel={MESSAGE_MENU_WORDS.menuLabel}
          onLayout={(event: LayoutChangeEvent) => {
            const { height } = event.nativeEvent.layout;
            setMenu((before) => before ?? height);
          }}
        >
          <MenuRows tiles={tiles} entries={entries} onClose={onClose} />
        </Animated.View>
      </View>
    </Layer>
  );
}

/**
 * The conversation a message is held in: it moves by `shift` while one that
 * is near the screen's edge makes room for its menu (`MessageMenu`), and is
 * back where it was once that closes. While `held` it is drawn as it was when
 * the message was measured: what arrives meanwhile would push the message out
 * from under its own menu, and shows once the menu closes.
 */
export function HeldConversation({
  shift,
  held,
  children,
}: {
  shift: SharedValue<number>;
  /** The held message has been measured, and its menu is open. */
  held: boolean;
  children: ReactNode;
}) {
  const [still, setStill] = useState<ReactNode>(null);
  if (held && still === null) setStill(children);
  if (!held && still !== null) setStill(null);
  const moves = useAnimatedStyle(() => ({
    transform: [{ translateY: shift.get() }],
  }));
  return (
    <HeldContext.Provider value={held}>
      <Animated.View style={[styles.fill, moves]}>
        {still ?? children}
      </Animated.View>
    </HeldContext.Provider>
  );
}

const HeldContext = createContext(false);

/**
 * The scroll of a conversation a message can be held in. It stays where it is
 * under the open menu: the finger that held the message is often still down,
 * and would drag the messages out from under it.
 */
export function HeldScroll(props: ScrollViewProps & { ref?: Ref<ScrollView> }) {
  return <ScrollView {...props} scrollEnabled={!useContext(HeldContext)} />;
}

/** The quick reactions in Noto, then the picker's way in (R6Phones). */
function QuickReactions({ mine, onReact, onMore }: Reactions) {
  const accent = useAccent();
  const quick = useQuickReactions();
  return (
    <View style={styles.row} testID="quick-reactions">
      {quick.map((emoji) => {
        const on = mine(emoji);
        return (
          <Pressable
            key={emoji}
            accessibilityRole="button"
            accessibilityLabel={CHAT_PICKER_WORDS.reactWith(emoji)}
            accessibilityState={{ selected: on }}
            onPress={() => onReact(emoji)}
            style={({ pressed }) => [
              styles.reaction,
              on && { backgroundColor: accent.subtleBg },
              pressed && !on && styles.reactionDown,
            ]}
          >
            <Text style={styles.emoji}>
              <Emoji emoji={emoji} role="title" />
            </Text>
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={MESSAGE_MENU_WORDS.react}
        onPress={onMore}
        style={({ pressed }) => [
          styles.reaction,
          pressed && styles.reactionDown,
        ]}
      >
        <Symbol name="react" tint={color.textMuted} />
      </Pressable>
    </View>
  );
}

/** How tall the reactions stand. */
const REACTIONS = size.barRow;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  menu: { position: "absolute", minWidth: size.menu },
  reactions: {
    position: "absolute",
    height: REACTIONS,
    justifyContent: "center",
    paddingHorizontal: space[1.5],
    borderRadius: radius.full,
  },
  row: { flexDirection: "row", alignItems: "center" },
  // Seven are inside a narrow phone's screen.
  reaction: {
    width: size.control,
    height: size.controlLarge,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  reactionDown: { backgroundColor: color.fillActive },
  emoji: { ...text("title"), color: color.text },
});
