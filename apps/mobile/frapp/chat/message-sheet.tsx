import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  isDangerRow,
  MESSAGE_MENU_ROW_LABELS,
  type MessageMenuRowId,
  messageMenuRows,
} from "@repo/chat-core/message-menu";
import { CHAT_PICKER_WORDS, MESSAGE_MENU_WORDS } from "@repo/validation";
import { useQuickReactions } from "@/lib/chat/emoji-choices";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Emoji } from "../ui/emoji";
import { type MenuEntry, MenuSheet } from "../ui/menu";
import { useAccent } from "../ui/provider";
import { Symbol, type SymbolName } from "../ui/symbol";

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
export type MessageSheetHandlers = Partial<
  Record<MessageMenuRowId, () => void>
>;

/**
 * The sheet's rows: the order web's menu has (`messageMenuRows`), with the
 * words both apps share. The rows used most come first and the rare ones
 * straight after, then Report and Delete under a line of their own, Delete
 * in red (`menuOrder`). Where web tucks the rare rows behind More, the
 * phone lists them a scroll away, with no line between (R6Phones). Forward
 * is the one row placed apart from web: in the main group, right after
 * Reply in thread (`forwardIn`, #7028).
 */
export function messageSheetEntries(
  rows: ReturnType<typeof messageMenuRows>,
  on: MessageSheetHandlers,
  /**
   * A row whose words depend on the message: Save to Photos' count (#7567),
   * Block's name.
   */
  labels: Partial<Record<MessageMenuRowId, string>> = {},
): MenuEntry[] {
  const entry = (id: MessageMenuRowId): MenuEntry[] => {
    const onSelect = on[id];
    return onSelect
      ? [
          {
            label: labels[id] ?? MESSAGE_MENU_ROW_LABELS[id],
            track: "message-sheet: labels",
            icon: ROW_SYMBOL[id],
            onSelect,
            danger: isDangerRow(id),
          },
        ]
      : [];
  };
  const common = [...rows.main, ...rows.rare].flatMap(entry);
  const last = rows.last.flatMap(entry);
  return common.length > 0 && last.length > 0
    ? [...common, "separator", ...last]
    : [...common, ...last];
}

/**
 * A message's press-and-hold sheet on the phone (#6978, R6Phones): web's
 * message menu as a sheet that stands where the keyboard would, so the
 * message stays in view, lit, above it. The reactions sit at its head: up
 * to six of the member's most used emoji (or the four defaults), each one
 * press, then the picker; under them the rows, with the rare ones a scroll away and
 * Report last. A screen reader's escape, a tap outside or a drag down
 * closes it.
 */
export function MessageSheet({
  open,
  entries,
  reactions,
  onClose,
}: {
  open: boolean;
  entries: readonly MenuEntry[];
  /**
   * The reactions row, where the member may react here; `null` where they
   * can't (a read-only channel, the audit log), as web hides its toolbar's.
   */
  reactions: {
    /** Which of the quick emoji the viewer has already reacted with. */
    mine: (emoji: string) => boolean;
    onReact: (emoji: string) => void;
    onMore: () => void;
  } | null;
  onClose: () => void;
}) {
  return (
    <MenuSheet
      open={open}
      entries={entries}
      onClose={onClose}
      label={MESSAGE_MENU_WORDS.menuLabel}
      height="short"
      head={
        reactions ? (
          <QuickReactions
            mine={reactions.mine}
            onReact={(emoji) => {
              onClose();
              reactions.onReact(emoji);
            }}
            onMore={() => {
              onClose();
              reactions.onMore();
            }}
          />
        ) : null
      }
    />
  );
}

/**
 * The sheet's head: the quick reactions in Noto, then the picker's way in,
 * as round buttons a thumb can reach across the sheet (R6Phones). Seven
 * fit across a phone; on a narrow one they shrink alike, never wrap.
 */
function QuickReactions({
  mine,
  onReact,
  onMore,
}: {
  mine: (emoji: string) => boolean;
  onReact: (emoji: string) => void;
  onMore: () => void;
}) {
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
              on && {
                borderColor: accent.border,
                backgroundColor: accent.subtleBg,
              },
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

const styles = StyleSheet.create({
  // The sheet's head already sits inside the screen's inset.
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: space[1],
  },
  reaction: {
    flex: 1,
    maxWidth: size.controlLarge,
    aspectRatio: 1,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.fillHover,
  },
  reactionDown: { backgroundColor: color.fillActive },
  emoji: { ...text("title"), color: color.text },
});
