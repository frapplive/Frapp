import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import { memberLabel } from "@repo/hooks";
import type { MemberAvatarTint } from "@repo/hooks";
import { SignetTokens } from "@repo/theme/signet";
import { visibleReactions, type BlockState } from "@repo/chat-core/blocks";
import {
  ALL_REACTORS_TAB,
  reactorTabs,
  type ReactorRow,
  type ReactorTab,
} from "@repo/chat-core/reactors";
import type { ChatMessage, ReactionState } from "@repo/chat-core/types";
import { MemberAvatar } from "@/components/member-avatar";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetScrim,
  TallSheetHeader,
  useGuardedSheetRef,
  useSheetBackgroundStyle,
  useSheetClose,
  useSheetTopInset,
  SHEET_STACK_BEHAVIOR,
} from "@/components/sheet-scaffold";
import { useChapterBranding } from "@/lib/chapter-branding";
import { initialsFor } from "@/lib/chat/display-name";
import { selectionHaptic } from "@/lib/haptics";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";
import { avatarRadius, typeRole, useFrappTheme } from "@/lib/theme";

/** The viewer's own row, as the thread's author line names them. */
const YOU = "You";

/**
 * Who reacted to a message (#6635): long-press a reaction chip and the sheet
 * opens on that emoji's tab; "See reactions" in the message's long-press menu
 * opens it on All. Slack's, Discord's and iMessage's reaction lists are laid
 * out this way: a row of tabs, All first and then one per emoji with its
 * count, over the list of who reacted, "You" first.
 *
 * **The list is the chips' set.** It reads the message's reactions live from
 * the thread's cache, after the viewer's block list (`visibleReactions`), so a
 * blocked member is never named and every tab's count is its chip's. A
 * reaction added or taken back while the sheet is up shows at once; a tab
 * whose last reaction went falls back to All, and a message with none left
 * (or deleted) closes the sheet.
 *
 * Opens at half height, over a scrim that closes it, and drags to full height
 * for a long list (`components.md` § Surface size). A row opens that member's
 * profile, as their name in the thread does.
 */
export interface ReactorsSheetProps {
  /** The message's reactions after the block list, or `null` for none. */
  reactions: ReactionState | null;
  /** The tab shown: the chip that opened it, All, or the one picked since. */
  tab: string;
  onSelectTab: (key: string) => void;
  viewerId: string;
  nameFor: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor?: (userId: string) => MemberAvatarTint;
  /** Opens a member's profile; without it rows are read-only. */
  onOpenProfile?: (userId: string) => void;
}

const SNAP_POINTS = ["55%", "100%"];

export const ReactorsSheet = forwardRef<BottomSheetModal, ReactorsSheetProps>(
  function ReactorsSheet(
    {
      reactions,
      tab: tabKey,
      onSelectTab,
      viewerId,
      nameFor,
      avatarFor,
      avatarTintFor,
      onOpenProfile,
    },
    ref,
  ) {
    const closeSheet = useSheetClose(ref);
    const { modalRef, onAnimate, markClosed } = useGuardedSheetRef(ref);
    const { tokens } = useFrappTheme();
    const styles = createStyles(tokens);
    const backgroundStyle = useSheetBackgroundStyle();
    const sheetTopInset = useSheetTopInset();

    const tabs = useMemo(
      () => reactorTabs(reactions, viewerId),
      [reactions, viewerId],
    );
    const tab = tabs.find((each) => each.key === tabKey) ?? tabs[0] ?? null;

    // Nothing left to list: the last reaction went, or the message did.
    const empty = tabs.length === 0;
    useEffect(() => {
      if (empty) closeSheet();
    }, [empty, closeSheet]);

    const openProfile = onOpenProfile
      ? (userId: string) => {
          closeSheet();
          onOpenProfile(userId);
        }
      : undefined;

    return (
      <BottomSheetModal
        ref={modalRef}
        stackBehavior={SHEET_STACK_BEHAVIOR}
        snapPoints={SNAP_POINTS}
        enableDynamicSizing={false}
        topInset={sheetTopInset}
        backgroundStyle={backgroundStyle}
        handleComponent={SheetGrabber}
        backdropComponent={SheetScrim}
        onAnimate={onAnimate}
        onDismiss={markClosed}
      >
        <SheetBackToClose onClose={closeSheet} />
        <BottomSheetScrollView
          onAccessibilityEscape={closeSheet}
          style={styles.scroll}
          contentContainerStyle={styles.body}
          stickyHeaderIndices={[0]}
        >
          <View style={styles.stickyHeader}>
            <TallSheetHeader title="Reactions" onClose={closeSheet} />
            <ReactorTabs
              tabs={tabs}
              selected={tab?.key ?? null}
              onSelect={onSelectTab}
              styles={styles}
            />
          </View>
          <View>
            {tab?.rows.map((row) => (
              <ReactorListRow
                key={row.userId}
                row={row}
                showEmojis={tab.key === ALL_REACTORS_TAB}
                isViewer={row.userId === viewerId}
                name={memberLabel(nameFor(row.userId), row.userId)}
                avatarUrl={avatarFor(row.userId)}
                tint={avatarTintFor?.(row.userId) ?? null}
                styles={styles}
                onOpenProfile={openProfile}
              />
            ))}
          </View>
        </BottomSheetScrollView>
      </BottomSheetModal>
    );
  },
);

/** The tab label's count: All counts people, an emoji tab its chip's number. */
export function reactorTabLabel(tab: ReactorTab): string {
  return `${tab.emoji ?? "All"} ${tab.rows.length}`;
}

function ReactorTabs({
  tabs,
  selected,
  onSelect,
  styles,
}: {
  tabs: ReactorTab[];
  selected: string | null;
  onSelect: (key: string) => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const { accent, accentSubtle, accentBorder } = useChapterBranding();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      contentContainerStyle={styles.tabs}
    >
      {tabs.map((tab) => {
        const on = tab.key === selected;
        const label = reactorTabLabel(tab);
        return (
          <Pressable
            key={tab.key}
            testID={`reactors-tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={
              tab.emoji
                ? `${tab.emoji}, ${tab.rows.length}`
                : `All, ${tab.rows.length}`
            }
            hitSlop={TAB_HIT_SLOP}
            onPress={() => {
              if (on) return;
              selectionHaptic();
              onSelect(tab.key);
            }}
            style={[
              styles.tab,
              on
                ? [
                    styles.tabOn,
                    {
                      backgroundColor: accentSubtle,
                      borderColor: accentBorder,
                    },
                  ]
                : null,
            ]}
          >
            <Text
              style={on ? [styles.tabText, { color: accent }] : styles.tabText}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function ReactorListRow({
  row,
  showEmojis,
  isViewer,
  name,
  avatarUrl,
  tint,
  styles,
  onOpenProfile,
}: {
  row: ReactorRow;
  /** All lists what each member reacted with; an emoji's own tab needn't. */
  showEmojis: boolean;
  isViewer: boolean;
  name: string;
  avatarUrl: string | null;
  tint: MemberAvatarTint | null;
  styles: ReturnType<typeof createStyles>;
  onOpenProfile?: (userId: string) => void;
}) {
  const label = isViewer ? YOU : name;
  const emojis = row.emojis.join(" ");
  return (
    <Pressable
      testID={`reactor-row-${row.userId}`}
      style={({ pressed }) => [
        styles.row,
        pressed && onOpenProfile ? styles.pressed : null,
      ]}
      accessibilityRole={onOpenProfile ? "button" : undefined}
      accessibilityLabel={showEmojis ? `${label}, ${emojis}` : label}
      accessibilityHint={onOpenProfile ? "Opens their profile" : undefined}
      disabled={!onOpenProfile}
      onPress={() => onOpenProfile?.(row.userId)}
    >
      <MemberAvatar
        uri={avatarUrl}
        initials={initialsFor(name)}
        size={AVATAR_SIZE}
        tint={tint}
        style={styles.avatar}
        textStyle={styles.avatarText}
      />
      <Text numberOfLines={1} style={styles.name}>
        {label}
      </Text>
      {showEmojis ? (
        <Text style={styles.emojis} importantForAccessibility="no">
          {emojis}
        </Text>
      ) : null}
    </Pressable>
  );
}

/**
 * The thread's half: the sheet, and `open` for the chips' long-press and the
 * message menu's row. Reads the message from the thread's cache on every
 * render, so the list follows the chips.
 */
export function useReactorsSheet({
  messageFor,
  blockState,
  viewerId,
  nameFor,
  avatarFor,
  avatarTintFor,
  onOpenProfile,
}: {
  messageFor: (messageId: string) => ChatMessage | undefined;
  blockState: BlockState;
  viewerId: string | null;
  nameFor: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor?: (userId: string) => MemberAvatarTint;
  onOpenProfile?: (userId: string) => void;
}): {
  open: (messageId: string, actionType: string | null) => void;
  dismiss: () => void;
  sheet: ReactNode;
} {
  const ref = useRef<BottomSheetModal>(null);
  const [target, setTarget] = useState<{
    messageId: string;
    tab: string;
  } | null>(null);

  const open = useCallback((messageId: string, actionType: string | null) => {
    selectionHaptic();
    setTarget({ messageId, tab: actionType ?? ALL_REACTORS_TAB });
    ref.current?.present();
  }, []);
  const selectTab = useCallback(
    (tab: string) => setTarget((prev) => (prev ? { ...prev, tab } : prev)),
    [],
  );
  const dismiss = useCallback(() => ref.current?.dismiss(), []);

  const message = target ? messageFor(target.messageId) : undefined;
  const reactions =
    message && !message.is_deleted
      ? visibleReactions(message.reactions, blockState, viewerId)
      : null;

  const sheet = viewerId ? (
    <ReactorsSheet
      ref={ref}
      reactions={reactions}
      tab={target?.tab ?? ALL_REACTORS_TAB}
      onSelectTab={selectTab}
      viewerId={viewerId}
      nameFor={nameFor}
      avatarFor={avatarFor}
      avatarTintFor={avatarTintFor}
      onOpenProfile={onOpenProfile}
    />
  ) : null;

  return { open, dismiss, sheet };
}

/** A tab chip's reach: up to the 44pt floor above and below its 28pt. */
const TAB_HIT_SLOP = { top: 8, bottom: 8 } as const;
/** `--touch-min`: a row that opens a profile is a control (foundations.md §9). */
const TOUCH_ROW_HEIGHT = 44;
/** The channel member list's avatar, so the two lists of people match. */
const AVATAR_SIZE = 24;

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    scroll: {
      flex: 1,
    },
    stickyHeader: {
      // Sticky, so it paints the sheet's own fill over the rows passing under.
      backgroundColor: tokens.color.surface.popover,
      paddingBottom: tokens.spacing.sm,
    },
    body: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xl,
    },
    tabs: {
      gap: tokens.spacing.sm - 2,
      paddingVertical: tokens.spacing.xs,
    },
    // The reaction chip's recipe (`message-item.tsx`), a step up for a tab,
    // on the raised fill since the sheet is already the popover surface.
    tab: {
      height: 28,
      paddingHorizontal: tokens.spacing.md,
      borderRadius: tokens.radius.chip + 1,
      backgroundColor: tokens.color.surface.surface1,
      alignItems: "center",
      justifyContent: "center",
    },
    // Colors come from the chapter accent at render, as the viewer's own chip.
    tabOn: {
      borderWidth: 1,
    },
    tabText: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.mutedForeground,
    },
    row: {
      minHeight: TOUCH_ROW_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
    pressed: {
      opacity: 0.6,
    },
    avatar: {
      width: AVATAR_SIZE,
      height: AVATAR_SIZE,
      borderRadius: avatarRadius(AVATAR_SIZE),
      backgroundColor: tokens.color.surface.surface1,
      alignItems: "center",
      justifyContent: "center",
    },
    avatarText: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    // The foreground, never the chapter accent (foundations.md §6).
    name: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
      flexShrink: 1,
      flexGrow: 1,
    },
    emojis: {
      ...typeRole(tokens.typography.role.body),
    },
  });
}
