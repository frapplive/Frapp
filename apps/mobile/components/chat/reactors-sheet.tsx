import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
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
import { FilterChips, type FilterChip } from "@/components/filter-chips";
import { PressableRow } from "@/components/list-section";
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
import { initialsFor } from "@/lib/chat/display-name";
import { selectionHaptic } from "@/lib/haptics";
import { BottomSheetScrollView } from "@/lib/sheet-scrollables";
import { avatarRadius, typeRole, useFrappTheme } from "@/lib/theme";

/** The viewer's own row, as the thread's author line names them. */
const YOU = "You";

/**
 * Who reacted to a message (#6635): long-press a reaction chip and the sheet
 * opens on that emoji's tab, the only way in (Winston dropped a message-menu
 * row for it, 2026-12-02). Slack's, Discord's and iMessage's reaction lists are laid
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
 * profile, as their name in the thread does, and the sheet comes back when
 * they return (`useReactorsSheet`). The tabs are the shared chip row
 * (`FilterChips`), which scrolls the tab it opened on into view.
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
  /** Opens a member's profile, from their row. */
  onOpenProfile: (userId: string) => void;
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

    // Nothing left to list: the last reaction went, or the message did. Every
    // render, not on a change of `empty`: a sheet reopened on the way back
    // from a profile may find its message emptied meanwhile. The close is
    // guarded, so it never reaches a sheet that isn't up (#3795).
    const empty = tabs.length === 0;
    useEffect(() => {
      if (empty) closeSheet();
    });

    const openProfile = (userId: string) => {
      closeSheet();
      onOpenProfile(userId);
    };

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
            <FilterChips
              scroll
              accessibilityLabel="Reactions"
              chips={tabs.map(tabChip)}
              selected={tab && tab.key !== ALL_REACTORS_TAB ? tab.key : null}
              onSelect={(value) => {
                selectionHaptic();
                onSelectTab(value ?? ALL_REACTORS_TAB);
              }}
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

/**
 * A tab as the shared chip row draws it (`FilterChips`, which scrolls the
 * lit chip into view): All is its `null` chip, and each count is the number
 * on that emoji's chip under the message.
 */
function tabChip(tab: ReactorTab): FilterChip {
  const label = tab.emoji ?? "All";
  return {
    value: tab.key === ALL_REACTORS_TAB ? null : tab.key,
    label,
    count: tab.rows.length,
    accessibilityLabel: `${label}, ${tab.rows.length}`,
  };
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
  onOpenProfile: (userId: string) => void;
}) {
  const label = isViewer ? YOU : name;
  const emojis = row.emojis.join(" ");
  return (
    <PressableRow
      testID={`reactor-row-${row.userId}`}
      style={styles.row}
      accessibilityRole="button"
      accessibilityLabel={showEmojis ? `${label}, ${emojis}` : label}
      accessibilityHint="Opens their profile"
      onPress={() => onOpenProfile(row.userId)}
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
    </PressableRow>
  );
}

/**
 * The screen's half: the sheet, and `open` for the chips' long-press. Reads
 * the message from the screen's cache on every render, so the list follows
 * the chips.
 *
 * It draws through the app's sheet provider, so it closes when the screen
 * blurs or `scope` (the channel) changes, or it would sit over the next
 * screen. A profile opened from a row pushes a screen, which blurs this one;
 * coming back reopens the sheet on the tab it was on, so checking a second
 * member doesn't start from the bare thread (`spec/ui/mobile/patterns.md`: a
 * sheet's way on returns to it), as the channel's member list does.
 */
export function useReactorsSheet({
  scope,
  messageFor,
  blockState,
  viewerId,
  nameFor,
  avatarFor,
  avatarTintFor,
  onOpenProfile,
}: {
  /** What the sheet belongs to (the channel, or the thread); a change closes it. */
  scope: string | null;
  messageFor: (messageId: string) => ChatMessage | undefined;
  blockState: BlockState;
  viewerId: string | null;
  nameFor: (userId: string) => string | null;
  avatarFor: (userId: string) => string | null;
  avatarTintFor?: (userId: string) => MemberAvatarTint;
  onOpenProfile: (userId: string) => void;
}): {
  open: (messageId: string, actionType: string) => void;
  sheet: ReactNode;
} {
  const ref = useRef<BottomSheetModal>(null);
  const [target, setTarget] = useState<{
    messageId: string;
    tab: string;
  } | null>(null);
  const reopenFor = useRef<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!scope) return;
      if (reopenFor.current === scope) ref.current?.present();
      reopenFor.current = null;
      return () => ref.current?.dismiss();
    }, [scope]),
  );

  const open = useCallback((messageId: string, actionType: string) => {
    selectionHaptic();
    setTarget({ messageId, tab: actionType });
    ref.current?.present();
  }, []);
  const selectTab = useCallback(
    (tab: string) => setTarget((prev) => (prev ? { ...prev, tab } : prev)),
    [],
  );
  const openProfile = useCallback(
    (userId: string) => {
      reopenFor.current = scope;
      onOpenProfile(userId);
    },
    [scope, onOpenProfile],
  );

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
      onOpenProfile={openProfile}
    />
  ) : null;

  return { open, sheet };
}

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
    row: {
      minHeight: TOUCH_ROW_HEIGHT,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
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
