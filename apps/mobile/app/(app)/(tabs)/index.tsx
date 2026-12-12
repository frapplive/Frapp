import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect, useIsFocused, useRouter } from "expo-router";
import {
  Alert,
  Pressable,
  type ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { syncLockedChannels } from "@repo/chat-core/density";
import {
  arrangeChannelSidebar,
  countsLookUnread,
  FOLD_ALL_LABEL,
  foldAllWrites,
  foldSectionLabel,
  groupChannelsByCategory,
  NO_MATCHING_CHANNELS,
  SHOW_ALL_CHANNELS_LABEL,
  SIDEBAR_SAVE_FAILED_BODY,
  SIDEBAR_SAVE_FAILED_TITLE,
  UNFOLD_ALL_LABEL,
  sidebarMutedChannelIds,
  sidebarSections,
  sidebarUnreadCounts,
  withUnreadThreadChannels,
  channelsWithUnreadThreads,
  unreadJumpRowKey,
  unreadJumpTargets,
  useCategories,
  useChannelLatestMessages,
  useChannelNotificationPreferences,
  landingChannelId,
  lastChannelLandingId,
  useActiveChapterId,
  useChannels,
  useChapterScope,
  canSetChannelBackground,
  canSetChannelDisplayLock,
  useChapterSetupChecklist,
  useChapterRoster,
  useCurrentUser,
  useNotifications,
  useEvents,
  useMemberDisplayNames,
  useSetChannelPinned,
  useSetSidebarFilter,
  useSetSidebarSectionCollapsed,
  useSidebarPreferences,
  useSidebarPreferencesRefetch,
  useTasks,
  useViewerUserId,
  channelRowActions,
  MANAGE_CHANNELS_PERMISSION,
  useChannelAccessOptions,
  useCurrentChapter,
  useDeleteChannel,
  useMarkChannelRead,
  usePermissionList,
  type ChannelRowActionKey,
  type ChatNotificationLevel,
  resolveAuthorLabel,
  resolveAuthorName,
} from "@repo/hooks";
import { channelPreviewLine } from "@repo/chat-core/channel-preview";
import { useAiSurfaces } from "@/lib/ai/availability";
import {
  can,
  canCreateChannel,
  isModuleEnabled,
  type SidebarSectionKey,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { ChapterMark } from "@/components/chapter-mark";
import { useAnchoredMenu } from "@/components/anchored-menu";
import { ChapterMenu, chapterMenuAnchor } from "@/components/chat/chapter-menu";
import { chapterSettingsAccess } from "@/lib/more/chapter-settings";
import { useRefetchAll } from "@/components/pull-to-refresh";
import { PushReminder } from "@/components/notifications/push-reminder";
import { ScreenShell, StickyHeader } from "@/components/screen-shell";
import { selectLevelSource } from "@/components/chat/notification-level-control";
import {
  NotificationsButton,
  SearchButton,
} from "@/components/chat/home-header";
import {
  ChannelThreadRows,
  useChannelThreads,
} from "@/components/chat/channel-thread-rows";
import { DisclosureGlyph, PlusGlyph } from "@/components/control-glyphs";
import { IconButton } from "@/components/icon-button";
import { selectChannelAccessOptions } from "@repo/hooks/channel-access";
import {
  ChannelFormSheet,
  type ChannelFormMode,
  type ChannelFormValues,
} from "@/components/chat/channel-form-sheet";
import { DeleteChannelSheet } from "@/components/chat/delete-channel-sheet";
import { accessOptionsStateOf } from "@/lib/chat/create-channel";
import { useCreateChannelAndOpen } from "@/lib/chat/use-create-channel-and-open";
import {
  ChannelFilterButton,
  ChannelFilterMenu,
  useChannelFilterMenu,
} from "@/components/chat/channel-filter-menu";
import { ChannelListSkeleton, ChannelRow } from "@/components/chat/channel-row";
import { channelMarkFor } from "@repo/hooks/channel-start";
import { gutterBleed, PressableRow } from "@/components/list-section";
import { ErrorState, NoChapterState } from "@/components/state-block";
import {
  MOBILE_SETUP_CHECKLIST_OMIT,
  SetupChecklistView,
} from "@/components/chat/setup-checklist";
import { NowCard } from "@/components/now-card";
import { UpNextStrip } from "@/components/chat/up-next-strip";
import { AwayCard } from "@/components/chat/away-card";
import {
  announcementChannelIds,
  awayRows,
  awaySinceLabel,
} from "@/lib/chat/away-updates";
import { useChatAway } from "@/lib/chat/use-chat-away";
import { useChapterBranding } from "@/lib/chapter-branding";
import {
  displayChannelName,
  isDirectChannel,
  listedChannels,
  selectCategories,
  selectChannels,
  type ChannelSummary,
} from "@/lib/chat/channel-list";
import {
  channelsErrorCopy,
  reportChannelsRefused,
} from "@/lib/chat/channels-error";
import {
  chatLaunchOpen,
  chatLaunchTaken,
  chatLaunchWindowLeftMs,
  claimChatLaunch,
  readLastChannel,
  settleChatLaunch,
} from "@/lib/chat/last-channel";
import {
  claimWelcomeLanding,
  isWelcomeDue,
} from "@/lib/onboarding/welcome-due";
import {
  useShownMuteLevels,
  useShownUnreadCounts,
} from "@/lib/chat/unread-first-paint";
import {
  ChannelActionsMenu,
  useChannelMenuWrites,
  type ChannelActionsMenuTarget,
} from "@/components/chat/channel-actions-menu";
import { pressHaptic } from "@/lib/haptics";
import { GestureDetector } from "react-native-gesture-handler";
import {
  returnToLabel,
  swipeToLastPan,
  useLastConversation,
} from "@/lib/chat/swipe-to-last";
import { useReduceMotion } from "@/lib/use-reduce-motion";
import { createSwipeClaim, SwipeClaimProvider } from "@/lib/swipe-claim";
import { focusReturnOf } from "@/lib/overlay";
import { openItemMenu } from "@/components/item-actions-menu";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { InlineNote } from "@/components/inline-note";
import { ScreenReady } from "@/lib/sentry/screen-ready";
import { usePrefetchUnreadChannels } from "@/lib/chat/prefetch-channel";
import { useServesChapterFeatures } from "@/lib/tenant-kind";
import { UnreadJumpPill } from "@/components/chat/unread-jump-pill";
import { useUnreadJump } from "@/lib/chat/use-unread-jump";
import { channelSettingsRoute } from "@/lib/chat/channel-settings-route";
import {
  ScreenScrollWatchProvider,
  useTabBarClearance,
} from "@/lib/floating-chrome";

/**
 * s04 — Chat home. Chat is home, so this is the tab bar's `index` route.
 *
 * Two surfaces, top to bottom: the UP NEXT pulse strip, then the channel
 * list with unread and mention badges. (Ask opens from the tab bar's +:
 * `navigation.md` § Global entries.)
 *
 * `ScreenShell` is the right host here even though it wraps its children in a
 * `ScrollView`: a chapter's channel list is tens of rows, not thousands, so
 * windowing buys nothing, and the shell already carries the `headerAction`
 * slot. The thread (s05) is the screen that genuinely
 * needs to escape the shell.
 *
 * **Unread and mention counts are read, never computed** — `GET /v1/channels/unread`
 * via `useChannelUnreadCounts`. `spec/behavior/chat/README.md` § Read Receipts
 * forbids re-deriving either: the server excludes the viewer's own and deleted
 * messages and counts a never-opened channel as fully unread, and a local
 * definition would disagree on exactly those cases.
 */

/** The line under the first heading while a filter is on, so a short list says why. */
function filterLineText(filters: { unreadOnly: boolean; hideMuted: boolean }) {
  if (filters.unreadOnly && filters.hideMuted) {
    return "Showing unread only, muted hidden.";
  }
  return filters.unreadOnly ? "Showing unread only." : "Muted channels hidden.";
}

export default function ChatHomeScreen() {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const router = useRouter();
  const { height: windowHeight } = useWindowDimensions();
  // Chat home is titled by the chapter, its mark and name, not by the word
  // "Chat" (`components/chapter-mark.tsx`).
  const { chapterName } = useChapterBranding();

  const channelsQuery = useChannels();
  // `none` when the server can't scope a chat read (#4094): the reads then
  // never go out, so the list would otherwise sit on its skeleton.
  const chapterScope = useChapterScope();
  const channelsError = channelsErrorCopy(channelsQuery.error, chapterName);
  useEffect(() => {
    if (channelsQuery.isError) reportChannelsRefused(channelsQuery.error);
  }, [channelsQuery.isError, channelsQuery.error]);
  const categoriesQuery = useCategories();
  // The server's counts, with what the phone already holds laid over until
  // they answer (`lib/chat/unread-first-paint.ts`, #4006).
  const unread = useShownUnreadCounts();
  const unreadQuery = unread.query;
  // A council has no events or tasks, and their routes refuse it (#5933).
  const chapterFeatures = useServesChapterFeatures();
  const eventsQuery = useEvents({ enabled: chapterFeatures });
  const tasksQuery = useTasks({ enabled: chapterFeatures });
  // A DM row's title is the *other* participant, so the list needs the viewer's
  // `users.id` to subtract. Deliberately not `useChatRuntime()`, which would
  // boot the outbox flush from this screen. The badges stay live without it:
  // the realtime manager is bound app-wide (`useChatRealtimeBinding`, #3698).
  const viewerId = useViewerUserId();
  const { byId: memberNames, nameFor } = useMemberDisplayNames();

  // A DM the member hid (#2303) is still in the payload, so a thread opened by
  // id keeps resolving. The list leaves it out.
  const allChannels = useMemo(
    () => selectChannels(channelsQuery.data),
    [channelsQuery.data],
  );
  // Always formal (#3787): copied where every thread row reads its density.
  // Only from a loaded list, so a refetch in flight never clears a lock.
  useEffect(() => {
    if (channelsQuery.data) syncLockedChannels(allChannels);
  }, [channelsQuery.data, allChannels]);
  // Chat home lists channels only; direct messages have their own tab,
  // Messages (#5310; a door at the top right from 2026-11-07 until then).
  const channels = useMemo(
    () =>
      listedChannels(allChannels).filter(
        (channel) => !isDirectChannel(channel),
      ),
    [allChannels],
  );
  // One map for the rows' badges and the arrangement alike, so a folded
  // header and the rows never disagree. `undefined` while the counts are
  // unknown (pending, or the last read failed): rows then draw no badge (after
  // a failure the warning below says why), and Unread only hides nothing.
  const unreadByChannelId = useMemo(
    () =>
      sidebarUnreadCounts({
        data: unread.data,
        isError: unread.isError,
      }),
    [unread.data, unread.isError],
  );

  // The member's own arrangement (#2877): pins, folded sections and the two
  // filters, stored server-side so they match web. A failed read leaves the
  // default arrangement, which hides nothing.
  const preferences = useSidebarPreferences();
  // A hook option, not `mutate`'s per-call `onError`, which fires only for the
  // latest write on the hook. The write has already put the list back on the
  // server's state; this says so.
  // One alert at a time: Fold all sends a write per section (#6053), and a
  // failed batch is one failure to the member, not one alert per section.
  const saveFailedShowing = useRef(false);
  const sidebarWriteOptions = useMemo(
    () => ({
      onError: () => {
        if (saveFailedShowing.current) return;
        saveFailedShowing.current = true;
        const settle = () => {
          saveFailedShowing.current = false;
        };
        Alert.alert(
          SIDEBAR_SAVE_FAILED_TITLE,
          SIDEBAR_SAVE_FAILED_BODY,
          [{ text: "OK", onPress: settle }],
          { onDismiss: settle },
        );
      },
    }),
    [],
  );
  const { mutate: setChannelPinned } = useSetChannelPinned(sidebarWriteOptions);
  const { mutate: setSectionCollapsed } =
    useSetSidebarSectionCollapsed(sidebarWriteOptions);
  const { mutate: setSidebarFilter } = useSetSidebarFilter(sidebarWriteOptions);
  const notificationPrefsQuery = useChannelNotificationPreferences();

  // A row's long-press menu (owner, 2026-11-06): web's right-click actions in
  // our own glass menu. Which rows show is `channelRowActions`, scoped to the
  // member's permissions, so Delete channel needs `channels:manage`.
  const permissions = usePermissionList();
  const markRead = useMarkChannelRead();
  const deleteChannel = useDeleteChannel();
  const createChannelAndOpen = useCreateChannelAndOpen();
  const canManageChannels = can(MANAGE_CHANNELS_PERMISSION, permissions);
  // New channel asks for what the create route and the sheet's lists take
  // (`canCreateChannel`, #5296), not `channels:manage` alone, which offered a
  // form whose save the server refused without `channels:create`.
  const canCreateChannels = canCreateChannel(permissions);
  // New channel (#3838): one sheet, mounted fresh for each opening
  // (`formKey`), so a draft never carries to the next. Edit channel is its
  // own screen since #6031.
  const channelFormRef = useRef<BottomSheetModal>(null);
  const [channelForm, setChannelForm] = useState<{
    mode: ChannelFormMode;
    key: number;
  } | null>(null);
  // What who-can-see and who-can-post can name (#3702), read only while the
  // form is open: the route needs `channels:manage` anyway.
  const accessOptionsQuery = useChannelAccessOptions(
    canManageChannels && channelForm !== null,
  );
  const accessOptions = useMemo(
    () => selectChannelAccessOptions(accessOptionsQuery.data),
    [accessOptionsQuery.data],
  );
  const openChannelForm = useCallback((mode: ChannelFormMode) => {
    setChannelForm((current) => ({ mode, key: (current?.key ?? 0) + 1 }));
  }, []);
  // Presented once the new sheet has mounted and its ref is the new one.
  const channelFormKey = channelForm?.key;
  useEffect(() => {
    if (channelFormKey !== undefined) channelFormRef.current?.present?.();
  }, [channelFormKey]);
  const deleteSheetRef = useRef<BottomSheetModal>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const submitChannelForm = useCallback(
    async (values: ChannelFormValues) => {
      const mode = channelForm?.mode;
      if (!mode) return;
      // Creates it and opens it, as Chapter settings' New channel does.
      return createChannelAndOpen(values);
    },
    [channelForm, createChannelAndOpen],
  );
  // Notifications, Always formal and Background, as the thread header's
  // channel menu writes them (#6535).
  const menuWrites = useChannelMenuWrites();
  const [menuTarget, setMenuTarget] = useState<
    | (ChannelActionsMenuTarget & {
        onTogglePin: () => void;
      })
    | null
  >(null);
  const closeMenu = useCallback(() => setMenuTarget(null), []);
  const levelFor = useCallback(
    (channelId: string): ChatNotificationLevel | undefined =>
      notificationPrefsQuery.data?.find((row) => row.channel_id === channelId)
        ?.level,
    [notificationPrefsQuery.data],
  );
  function runMenuAction(key: ChannelRowActionKey) {
    const target = menuTarget;
    if (!target) return;
    switch (key) {
      case "mark-read":
        markRead.mutate(target.channelId);
        return;
      case "toggle-pin":
        target.onTogglePin();
        return;
      case "edit":
        // A channel's settings are a screen of their own (#6031), as web's
        // channel page is.
        router.push(channelSettingsRoute(target.channelId));
        return;
      case "arrange":
        router.push("/arrange-channels");
        return;
      case "delete":
        // A sheet, not a system alert: the name has to be typed (#3838),
        // and Android's alert holds no text field.
        setDeleteTarget({ id: target.channelId, name: target.name });
        deleteSheetRef.current?.present?.();
        return;
      default:
        // Copy link is web's (the surface below leaves it out), and
        // Notifications opens in the menu itself.
        return;
    }
  }
  // Everything the screen draws: rows, categories, badges, the agenda, mute
  // state, the arrangement, the names a DM row is titled with, the viewer a
  // DM title subtracts, and the header bell's inbox.
  const sidebarRefetch = useSidebarPreferencesRefetch();
  const rosterQuery = useChapterRoster();
  const viewerQuery = useCurrentUser();
  const inboxQuery = useNotifications();
  // The officer setup checklist. Held here, not in its view, so the pull below
  // re-reads the lists it counts.
  const setup = useChapterSetupChecklist({
    omit: MOBILE_SETUP_CHECKLIST_OMIT,
  });
  // Threads under their channel (#5277, Paul 2026-11-17, after Discord's):
  // the member's active threads, indented under each channel row. They were
  // a Threads row and sheet (#4960, #5139) until then. The pull re-reads them.
  const { byChannel: threadsByChannel, query: memberThreadsQuery } =
    useChannelThreads();
  const refresh = useRefetchAll([
    { refetch: setup.refetch },
    viewerQuery,
    inboxQuery,
    channelsQuery,
    categoriesQuery,
    unreadQuery,
    eventsQuery,
    tasksQuery,
    notificationPrefsQuery,
    sidebarRefetch,
    rosterQuery,
    memberThreadsQuery,
  ]);

  // Categories are grouping only. While they load, or if the read fails,
  // `selectCategories` gives `[]` and every channel sits under CHANNELS, the
  // layout from before categories, rather than the list waiting on them or
  // losing rows.
  const categories = useMemo(
    () => selectCategories(categoriesQuery.data),
    [categoriesQuery.data],
  );
  // Both filters apply only while their data is known. The shared helpers
  // give `undefined` while a read is pending or its last attempt failed, so a
  // filter never hides a row on missing or stale data.
  const mutedChannelIds = useMemo(
    () =>
      sidebarMutedChannelIds({
        data: notificationPrefsQuery.data,
        isError: notificationPrefsQuery.isError,
      }),
    [notificationPrefsQuery.data, notificationPrefsQuery.isError],
  );
  // What unread styling reads (#6471), the other way round from the filter's
  // set above: the last good levels, or the ones saved last launch until they
  // load, and while none were ever known a plain unread is quiet unless a push
  // for it is in the tray, so a muted channel never lights its row on a cold
  // start. Mentions and DMs light whatever the levels say. The rows, Unread
  // only, folds and the New unreads pill all read `quietsUnread`, so they agree.
  const { mutedIds: knownMutedIds, quiets: quietsUnread } =
    useShownMuteLevels();
  // Channels whose threads have replies new to the member (#5277).
  const unreadThreadChannelIds = useMemo(
    () => channelsWithUnreadThreads(threadsByChannel),
    [threadsByChannel],
  );
  // What the arrangement reads as unread: the server's counts, plus one for a
  // channel whose thread has new replies (#5277), so Unread only keeps that
  // channel and its thread rows, and a folded section keeps it in view.
  // The rows' own badges still read the server's counts alone.
  const arrangementUnread = useMemo(
    () => withUnreadThreadChannels(unreadByChannelId, unreadThreadChannelIds),
    [unreadByChannelId, unreadThreadChannelIds],
  );
  const threadAuthorName = useCallback(
    (userId: string) => memberNames[userId] ?? null,
    [memberNames],
  );
  const filterMenu = useChannelFilterMenu();
  // The chapter name atop the screen opens the chapter menu: Chapter settings
  // and Switch chapter, as web's chapter row does (Paul, 2026-11-19).
  const chapterMenu = useAnchoredMenu();
  const showChapterSettings = chapterSettingsAccess(permissions).any;
  const titleOf = useCallback(
    (channel: ChannelSummary) =>
      displayChannelName(channel, viewerId, memberNames),
    [viewerId, memberNames],
  );
  // Labels per `spec/behavior/chat/README.md` § Channels (the "Channel
  // categories" rule): the default group is "Channels", and it stays first
  // below Pinned.
  const inputSections = useMemo(
    () =>
      sidebarSections(groupChannelsByCategory(channels, categories), {
        channels: "Channels",
        direct: "Direct messages",
      }),
    [channels, categories],
  );
  const arranged = useMemo(() => {
    return arrangeChannelSidebar({
      sections: inputSections,
      pinnedIds: preferences.pinnedIds,
      collapsed: preferences.collapsed,
      // Unread only hides nothing on counts that aren't the server's yet.
      filters: unread.provisional
        ? { ...preferences.filters, unreadOnly: false }
        : preferences.filters,
      activeChannelId: null,
      titleOf,
      unreadByChannelId: arrangementUnread,
      mutedChannelIds,
      quietsPlainUnread: quietsUnread,
    });
  }, [
    inputSections,
    preferences,
    unread.provisional,
    arrangementUnread,
    mutedChannelIds,
    quietsUnread,
    titleOf,
  ]);
  const filtersOn =
    preferences.filters.unreadOnly || preferences.filters.hideMuted;
  // A heading's menu (#6053), web's heading menu on the phone's long-press:
  // fold this section, or every section at once. Fold all folds the headings
  // drawn; Unfold all unfolds every folded section; each writes only what it
  // changes (`foldAllWrites`, one rule with web).
  const setAllFolded = (fold: boolean) => {
    for (const sectionKey of foldAllWrites({
      drawn: arranged.sections,
      all: inputSections,
      collapsed: preferences.collapsed,
      fold,
    })) {
      setSectionCollapsed({ sectionKey, collapsed: fold });
    }
  };
  const headingMenuActions = (
    sectionKey: SidebarSectionKey,
    label: string,
    collapsed: boolean,
  ) => [
    {
      key: "fold",
      label: foldSectionLabel(label, collapsed),
      run: () => setSectionCollapsed({ sectionKey, collapsed: !collapsed }),
    },
    { key: "fold-all", label: FOLD_ALL_LABEL, run: () => setAllFolded(true) },
    {
      key: "unfold-all",
      label: UNFOLD_ALL_LABEL,
      run: () => setAllFolded(false),
    },
  ];

  // New unreads (#6045): a pill over the list's top or bottom edge while an
  // unread channel is scrolled out of view that way, as Discord and Slack
  // draw theirs. What counts is the rows' and folded headings' own rule
  // (`unreadJumpTargets`, web's too). The pinned heading covers the top of the
  // body, and the floating bar its bottom.
  const scrollRef = useRef<ScrollView>(null);
  const safeArea = useSafeAreaInsets();
  const tabBarClearance = useTabBarClearance();
  const jumpInsets = useMemo(
    () => ({ top: tokens.touch.minimum, bottom: tabBarClearance }),
    [tokens.touch.minimum, tabBarClearance],
  );
  const jumpTargets = useMemo(
    () =>
      unreadJumpTargets(arranged, {
        // Not on counts the phone saved: only the server's answer is news.
        unreadByChannelId: unread.provisional ? undefined : unreadByChannelId,
        mutedChannelIds,
        // The rows' own rule, so a pill points only at rows drawn unread.
        quietsPlainUnread: quietsUnread,
        unreadThreadChannelIds,
        activeChannelId: null,
      }),
    [
      arranged,
      unread.provisional,
      unreadByChannelId,
      mutedChannelIds,
      quietsUnread,
      unreadThreadChannelIds,
    ],
  );
  const unreadJump = useUnreadJump({
    targets: jumpTargets,
    scrollRef,
    insets: jumpInsets,
    // A pin or a fold moves rows without changing the content's height.
    layout: arranged,
  });

  /*
    Launch opens the last channel the member was in, the way Discord does
    (owner, 2026-11-05). Once per app process, only once the list has
    answered, so a channel that was deleted or is no longer visible falls
    through to this list instead of a thread that cannot load. A notification
    tap that launched the app goes where it points instead, and so does
    anything the member does before the list answers: leaving chat home
    settles the launch, and so does the launch window running out
    (`lib/chat/last-channel.ts`). Back from the thread returns here.

    A link that cold-launches the app onto a pushed screen mounts chat home
    under it, unfocused, as the stack's anchor (`app/(app)/_layout.tsx`).
    That launch went where the link points, so chat home settles it rather
    than pushing a channel over the linked screen.
  */
  useFocusEffect(useCallback(() => () => settleChatLaunch(), []));
  const isFocused = useIsFocused();
  // What the jump's read checks when it answers: whether chat home is still
  // mounted and in front. It cancels nothing, so effects re-running keep the
  // jump.
  const inFront = useRef(false);
  useEffect(() => {
    inFront.current = isFocused;
    return () => {
      inFront.current = false;
    };
  }, [isFocused]);
  const chapterId = useActiveChapterId();
  const listAnswered = channelsQuery.isSuccess;
  // While the jump may still happen the list stays behind the skeleton, and
  // the thread opens with no slide, so launch reads as landing in the channel
  // rather than the list flashing and a channel sliding over it (owner,
  // 2026-11-07). A failed list read, or a launch that settles without a jump,
  // lets the list show.
  const [holdingForLaunch, setHoldingForLaunch] = useState(() =>
    chatLaunchOpen(),
  );
  useEffect(() => {
    if (!holdingForLaunch) return;
    if (channelsQuery.isError || viewerQuery.isError || !isFocused) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- release the launch hold on an external edge (a failed list or account read, chat home losing focus)
      setHoldingForLaunch(false);
    }
    // Past the launch window the jump can no longer happen.
    const timer = setTimeout(
      () => setHoldingForLaunch(false),
      chatLaunchWindowLeftMs(),
    );
    return () => clearTimeout(timer);
  }, [holdingForLaunch, channelsQuery.isError, viewerQuery.isError, isFocused]);
  useEffect(() => {
    if (!listAnswered || !viewerId) return;
    if (!isFocused) {
      settleChatLaunch();
      return;
    }
    // No cancellation on cleanup: the claim is spent either way, and a
    // cancelled read would lose the jump for good (Strict Mode re-runs this).
    // A new member fresh from s03 lands in the chapter's default channel,
    // where the welcome card waits (#5627), whenever chat home first shows.
    const launching = claimChatLaunch();
    const welcoming = claimWelcomeLanding(viewerId, chapterId);
    if (!launching && !welcoming) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the launch claim is a one-shot module flag outside React; nothing to hold for once it is spent
      setHoldingForLaunch(false);
      return;
    }
    const takenAtClaim = chatLaunchTaken();
    void Promise.all([
      readLastChannel(viewerId, chapterId),
      welcoming ? isWelcomeDue(viewerId, chapterId) : Promise.resolve(false),
    ])
      .then(([stored, welcomeDue]) => {
        const target = welcomeDue
          ? landingChannelId(allChannels, stored)
          : launching
            ? lastChannelLandingId(allChannels, stored)
            : null;
        // The read is not cancelled, so by now the member may have left chat
        // home, or launch gone to the new Frapp since the claim (#6443): a
        // channel must not open over either.
        if (target && inFront.current && chatLaunchTaken() === takenAtClaim) {
          openChannel(target, { landing: true });
        }
      })
      .finally(() => {
        // After the push, so the list is already covered when it shows.
        setHoldingForLaunch(false);
      });
    // Launch-only: `claimChatLaunch` makes later runs no-ops, so the list
    // changing afterwards never re-opens anything.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listAnswered, viewerId]);

  // Read ahead the unread channels and DMs the member is likely to open next
  // (#3699), so the thread paints rows as it slides in rather than its
  // skeleton. Muted ones are skipped unless they address the member (a
  // mention, or a DM): their rows draw them as read. Held while the launch
  // jump may still open the last channel, whose own read must not queue
  // behind these.
  const unreadChannelIds = useMemo(
    () =>
      listedChannels(allChannels)
        .filter((channel) =>
          // The rows' own rule (#3999), so a muted DM, which its row draws
          // unread, is read ahead too.
          countsLookUnread(
            isDirectChannel(channel),
            unreadByChannelId?.get(channel.id) ?? {
              unreadCount: 0,
              mentionCount: 0,
            },
            // Only a mute known from the levels skips it: reading ahead a
            // channel whose levels haven't loaded costs one request, and
            // skipping it would open the member's next channel on a skeleton.
            knownMutedIds?.has(channel.id) ?? false,
          ),
        )
        .map((channel) => channel.id),
    [allChannels, unreadByChannelId, knownMutedIds],
  );
  usePrefetchUnreadChannels(
    unreadChannelIds,
    isFocused && listAnswered && !!viewerId && !holdingForLaunch,
  );

  // "While you were away" (#5464): after hours off Chat, the few channels
  // with something new since (`lib/chat/use-chat-away.ts`). It opens on the
  // channels it found, leaves once those are read or on its close mark, and
  // waits for the launch jump, as the checklist below does.
  const away = useChatAway({ viewerId, chapterId, focused: isFocused });
  const awayStretch = away.stretch;
  const announcementIds = useMemo(
    () => announcementChannelIds(channelsQuery.data),
    [channelsQuery.data],
  );
  const awayLatest = useChannelLatestMessages({
    enabled: awayStretch !== null && !awayStretch.closed,
  });
  const awayList = useMemo(() => {
    if (!awayStretch || awayStretch.closed || !unreadByChannelId) return null;
    if (!awayLatest.data) return null;
    const latestById = new Map(
      awayLatest.data.map((row) => [row.channel_id, row]),
    );
    return awayRows({
      channels,
      unread: unreadByChannelId,
      announcementIds,
      mutedIds: mutedChannelIds,
      latestAt: new Map(
        awayLatest.data.map((row) => [row.channel_id, row.created_at]),
      ),
      since: awayStretch.since,
      onlyIds: awayStretch.ids,
      previewOf: (channelId) => {
        const latest = latestById.get(channelId);
        return latest
          ? channelPreviewLine(latest, {
              isOneToOne: false,
              viewerId,
              nameOf: (author) => resolveAuthorName(author, nameFor),
              fallbackLabel: (author) =>
                resolveAuthorLabel(author, nameFor, null),
            })
          : null;
      },
    });
  }, [
    awayStretch,
    unreadByChannelId,
    awayLatest.data,
    channels,
    announcementIds,
    mutedChannelIds,
    viewerId,
    nameFor,
  ]);
  const { freeze: freezeAway, end: endAway } = away;
  useEffect(() => {
    if (!awayStretch || awayList === null) return;
    // The first rows fix what the card is about; none left ends the stretch.
    if (awayList.length === 0) endAway();
    else if (awayStretch.ids === null) {
      freezeAway(awayList.map((row) => row.channelId));
    }
  }, [awayStretch, awayList, freezeAway, endAway]);
  const aiSurfaces = useAiSurfaces();
  const chapterQuery = useCurrentChapter();
  const enabledModules = chapterQuery.data?.enabled_modules;
  const topAwayChannelId = awayList?.[0]?.channelId ?? null;
  const awayCard =
    awayStretch &&
    !awayStretch.closed &&
    awayList &&
    awayList.length > 0 &&
    !channelsQuery.isPending &&
    !holdingForLaunch ? (
      <AwayCard
        rows={awayList}
        sinceLabel={awaySinceLabel(awayStretch.since, Date.now())}
        onOpen={(channelId) => openChannel(channelId)}
        onClose={away.close}
        onCatchUp={
          aiSurfaces.catchUp && topAwayChannelId
            ? () => openChannel(topAwayChannelId, { catchUp: true })
            : undefined
        }
        onOpenEvents={
          isModuleEnabled(enabledModules, "events")
            ? () => router.push("/events")
            : undefined
        }
        onOpenTasks={
          isModuleEnabled(enabledModules, "tasks")
            ? () => router.push("/tasks")
            : undefined
        }
      />
    ) : null;

  function openChannel(
    channelId: string,
    options?: { landing?: boolean; resume?: boolean; catchUp?: boolean },
  ) {
    // Object form, because the route takes a param. Note this is invisible to
    // `lib/routes.spec.ts`'s literal scan — the `pathname:` matcher added
    // alongside this slice is what keeps it covered. `landing` opens it with
    // no slide (`app/(app)/_layout.tsx`): the launch jump. `resume` brings it
    // back at the member's place: the swipe below (#6641).
    router.push({
      pathname: "/chat-thread",
      params: {
        channelId,
        ...(options?.landing ? { landing: "1" } : {}),
        ...(options?.resume ? { resume: "1" } : {}),
        ...(options?.catchUp ? { catchUp: "1" } : {}),
      },
    });
  }

  /*
    Swipe left to bring back the conversation last open (#6641), the way
    Discord's phone app swipes between the list and the open channel; swiping
    back to the list is the thread's own back gesture. It claims only a
    leftward drag and leaves the touch to the list's scroll, pull to refresh
    and the rows' long press once the finger moves vertically. `resume`
    brings the thread back at the member's place (`useThreadPlace`). With
    reduced motion on, the thread appears without the slide, as the launch
    jump does. A screen reader gets the same through each row's "Return to"
    action, since a swipe is not discoverable there.
  */
  const lastConversationId = useLastConversation({
    viewerId,
    chapterId,
    channels: allChannels,
  });
  const lastConversation = useMemo(() => {
    const channel = lastConversationId
      ? allChannels.find((candidate) => candidate.id === lastConversationId)
      : undefined;
    return channel
      ? {
          id: channel.id,
          label: returnToLabel(
            displayChannelName(channel, viewerId, memberNames),
            isDirectChannel(channel),
          ),
        }
      : null;
  }, [lastConversationId, allChannels, viewerId, memberNames]);
  const swipeBlocked =
    filterMenu.visible || chapterMenu.visible || menuTarget !== null;
  const reduceMotion = useReduceMotion();
  const returnToLast = () => {
    if (!lastConversation) return;
    openChannel(lastConversation.id, { resume: true, landing: reduceMotion });
  };
  // The pan is built once per state it depends on, and reads the latest
  // conversation when it fires.
  const returnToLastRef = useRef(returnToLast);
  useEffect(() => {
    returnToLastRef.current = returnToLast;
  });
  const hasLastConversation = lastConversation !== null;
  // Once the pan takes the touch, the row it started on must not also open
  // (`lib/swipe-claim.ts`, #4615).
  const [swipeClaim] = useState(createSwipeClaim);
  const swipeForward = useMemo(
    () =>
      swipeToLastPan({
        // Not under an open menu, whose own touches it would take.
        enabled: hasLastConversation && !swipeBlocked,
        claim: swipeClaim,
        onSwipe: () => returnToLastRef.current(),
      }),
    [hasLastConversation, swipeBlocked, swipeClaim],
  );

  function renderChannel(channel: ChannelSummary) {
    const counts = unreadByChannelId?.get(channel.id);
    const name = displayChannelName(channel, viewerId, memberNames);
    const pinned = preferences.pinnedIds.has(channel.id);
    const togglePin = () =>
      setChannelPinned({ channelId: channel.id, pinned: !pinned });
    const jumpKey = unreadJumpRowKey(channel.id);
    return (
      // Measured for the New unreads pills, and lit for a moment where one
      // landed (#6045).
      <View
        key={channel.id}
        ref={unreadJump.refFor(jumpKey)}
        collapsable={false}
        style={[
          styles.rowGroup,
          unreadJump.litKey === jumpKey ? styles.jumpLit : null,
        ]}
      >
        <ChannelRow
          name={name}
          mark={channelMarkFor(channel)}
          isPinned={pinned}
          isMuted={knownMutedIds?.has(channel.id) ?? false}
          quietsUnread={quietsUnread(channel.id)}
          unreadCount={counts?.unreadCount ?? 0}
          mentionCount={counts?.mentionCount ?? 0}
          onPress={() => openChannel(channel.id)}
          returnTo={
            lastConversation
              ? { label: lastConversation.label, onReturn: returnToLast }
              : undefined
          }
          onTogglePin={togglePin}
          onLongPress={(event, trigger) => {
            pressHaptic();
            setMenuTarget({
              channelId: channel.id,
              name,
              // A screen reader's "Channel actions" has no press point, so the
              // menu opens a third of the way down.
              pageY: event?.nativeEvent.pageY ?? windowHeight / 3,
              // The row, for a screen reader's focus back on close.
              trigger: focusReturnOf(event) ?? trigger ?? null,
              pinned,
              level: levelFor(channel.id),
              levelSource: selectLevelSource(
                notificationPrefsQuery.data,
                channel.id,
              ),
              actions: channelRowActions({
                channel,
                unread:
                  (counts?.unreadCount ?? 0) > 0 ||
                  (counts?.mentionCount ?? 0) > 0,
                pinned,
                permissions,
                surface: { copyLink: false, edit: true, arrange: true },
              }),
              canSetDisplayLock: canSetChannelDisplayLock(
                channel,
                viewerId,
                permissions,
              ),
              canSetBackground: canSetChannelBackground(channel, permissions),
              onTogglePin: togglePin,
            });
          }}
        />
        <ChannelThreadRows
          threads={threadsByChannel.get(channel.id)}
          channelLabel={`#${name}`}
          nameFor={threadAuthorName}
          viewerId={viewerId}
        />
      </View>
    );
  }

  // Which headings carry New channel (#3838): Channels and each category's,
  // for whoever can make one (`canCreateChannel`). Never Pinned.
  const sectionHasNewChannel = (sectionKey: string) =>
    canCreateChannels &&
    (sectionKey === "channels" || sectionKey.startsWith("category:"));
  const filterButton = (
    <ChannelFilterButton menu={filterMenu} active={filtersOn} />
  );
  // While a filter is on, the first heading says so in a line, so a short
  // list never reads as a chapter with fewer channels.
  const filterLine = filtersOn ? (
    <View style={styles.filterLine}>
      <Text style={styles.filterLineText}>
        {filterLineText(preferences.filters)}{" "}
      </Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() =>
          setSidebarFilter({ unread_only: false, hide_muted: false })
        }
      >
        <Text style={styles.filterLineAction}>Show all</Text>
      </Pressable>
    </View>
  ) : null;
  // The sections' stand-in while a filter has emptied them all, so the
  // button that undoes it stays on screen. It doesn't fold.
  const emptiedHeading = (
    <View style={styles.section}>
      <View style={styles.headingRow}>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.heading, styles.plainHeading]}
        >
          Channels
        </Text>
        {filterButton}
      </View>
      {filterLine}
    </View>
  );

  // Drawn over the screen, outside its scroll view, so no row moves under
  // them; never over an open menu.
  const listShown =
    chapterScope !== "none" &&
    !channelsQuery.isPending &&
    !holdingForLaunch &&
    channels.length > 0;
  const jumpPills =
    listShown && !filterMenu.visible && !chapterMenu.visible ? (
      <>
        {unreadJump.state.above ? (
          <UnreadJumpPill
            direction="above"
            side={unreadJump.state.above}
            onPress={() => unreadJump.jump("above")}
            style={{
              top: safeArea.top + tokens.touch.minimum + tokens.spacing.xs,
            }}
          />
        ) : null}
        {unreadJump.state.below ? (
          <UnreadJumpPill
            direction="below"
            side={unreadJump.state.below}
            onPress={() => unreadJump.jump("below")}
            style={{ bottom: safeArea.bottom + tabBarClearance }}
          />
        ) : null}
      </>
    ) : null;

  const screen = (
    <ScreenScrollWatchProvider value={unreadJump.onScroll}>
      <ScreenShell
        title={chapterName ?? "Frapp"}
        scrollRef={scrollRef}
        titleMark={<ChapterMark />}
        // Always a menu, even before the chapter's name is known: with no
        // chapter claim, or a chapter the API now refuses, Switch chapter in
        // it is the member's way out (the picker's empty state offers joining).
        titleMenu={{
          open: chapterMenu.visible,
          accessibilityLabel: chapterName
            ? `Chapter menu (currently ${chapterName})`
            : "Chapter menu",
          onOpen: (frame) => chapterMenu.open(chapterMenuAnchor(tokens, frame)),
          onClose: chapterMenu.close,
        }}
        refresh={refresh}
        overlay={{
          open: filterMenu.visible || chapterMenu.visible,
          content: (
            <>
              {jumpPills}
              {chapterMenu.visible ? (
                <ChapterMenu
                  menu={chapterMenu}
                  showChapterSettings={showChapterSettings}
                />
              ) : (
                <ChannelFilterMenu
                  menu={filterMenu}
                  unreadOnly={preferences.filters.unreadOnly}
                  hideMuted={preferences.filters.hideMuted}
                  onChange={setSidebarFilter}
                />
              )}
            </>
          ),
        }}
        headerAction={
          <View style={styles.headerActions}>
            {/* Search (#5139), then the inbox's bell (#3362). The member's
              avatar is the You tab since #3839, threads sit under their
              channels since #5277, and the Messages door became the
              Messages tab in #5310. Not in a council: `GET /v1/search`
              is a chapter route and refuses it (#5933). */}
            {chapterFeatures ? <SearchButton /> : null}
            <NotificationsButton />
          </View>
        }
      >
        {/* What's on right now, above everything else (#5777): Up next only
          ever looks ahead, so a meeting in progress lives here. */}
        <NowCard />
        {awayCard}
        <UpNextStrip
          events={eventsQuery.data}
          tasks={tasksQuery.data}
          viewerUserId={viewerId}
        />

        {/*
        The officer setup checklist (spec/product/modules.md § Setup
        checklist), under UP NEXT and above the channels, as the web rail
        draws it above its channel list. Only once channels have loaded, so it
        never sits on top of the skeleton or the error. Not in a council,
        whose home on the Activity tab holds its first steps (#5933).
      */}
        {setup.checklist &&
        chapterFeatures &&
        !channelsQuery.isPending &&
        !holdingForLaunch &&
        !(channelsQuery.isError && channelsQuery.data === undefined) ? (
          <SetupChecklistView
            checklist={setup.checklist}
            onHide={setup.hide}
            onReturnFromWeb={() => void setup.refetch()}
          />
        ) : null}

        {/*
        The one reminder to turn push on, the come-back for onboarding's
        "Not now" (`shouldOfferReminder`). Under the checklist, and only once
        channels have loaded, for the same reason the checklist waits.
      */}
        {!channelsQuery.isPending &&
        !holdingForLaunch &&
        !(channelsQuery.isError && channelsQuery.data === undefined) ? (
          <PushReminder />
        ) : null}

        {/*
        A failed unread fetch must not read as "everything is read". The counts
        are the only mention signal on this screen, so failing open would tell a
        member they have no @-mentions when they do — the precise failure the
        "never re-derive unread" rule exists to prevent. Say it instead.
      */}
        {unread.isError ? (
          <Text style={styles.unreadWarning}>
            Unread counts are unavailable right now, so badges may be missing.
          </Text>
        ) : null}
        {/* The same for the threads read (#5277): no rows must not read as
          "no threads". */}
        {memberThreadsQuery.isError && memberThreadsQuery.data === undefined ? (
          <Text style={styles.unreadWarning}>
            Threads couldn&apos;t load. Pull down to try again.
          </Text>
        ) : null}

        <ScreenReady
          ready={
            chapterScope === "none" ||
            (!channelsQuery.isPending && !holdingForLaunch)
          }
        />
        {chapterScope === "none" ? (
          // A member with no membership is on their way to `/join`
          // (`useOnboardingRedirect`); this is what a member of several
          // chapters with no chapter claim sees.
          <NoChapterState noun="its channels" />
        ) : channelsQuery.isPending || holdingForLaunch ? (
          <ChannelListSkeleton />
        ) : channelsQuery.isError && channelsQuery.data === undefined ? (
          // An explicit retry as well as the pull (#3385): this tab stays
          // mounted for the session, and a button is the recovery a member
          // sees without knowing the gesture. A *connectivity* blip
          // recovers on its own since C8 (#998) wired `onlineManager` and
          // `focusManager` (`lib/connection/query-connectivity.ts`).
          <ErrorState
            title={channelsError.title}
            body={channelsError.body}
            onRetry={() => void channelsQuery.refetch()}
            // Names what it retries, so the button still makes sense heard on
            // its own (a screen reader's list of buttons) and not only under
            // the card's title.
            retryLabel="Try loading channels again"
            isRetrying={channelsQuery.isFetching}
          />
        ) : channels.length === 0 ? (
          // No line saying channels appear here, which would only restate what
          // Chat is for; the one line says what to do (writing.md §4, as
          // amended 2026-11-05): an officer starts one here (#3838), and
          // anyone else asks.
          canCreateChannels ? (
            <InlineNote
              action={{
                label: "New channel",
                onPress: () =>
                  openChannelForm({ kind: "create", categoryId: null }),
              }}
            >
              No channels yet.
            </InlineNote>
          ) : (
            <InlineNote>No channels yet. Ask an admin to add one.</InlineNote>
          )
        ) : (
          <>
            {/*
            The list (2026-11-06 redesign): the member's sections, each row
            with its latest message and time. The filters sit behind the
            button on the first heading (before its +, #4679), as web's rail
            keeps them behind its Channels header; they used to be two chips above the
            list.
          */}
            {arranged.sections.length === 0
              ? emptiedHeading
              : arranged.sections.flatMap((section, index) => {
                  // The heading pins while its rows scroll under it (owner
                  // 2026-11-07), so it is the shell's own child, with the rows
                  // after it, not inside a section view (`StickyHeader`).
                  const line = index === 0 ? filterLine : null;
                  return [
                    <StickyHeader key={`${section.key}:heading`}>
                      <View style={styles.headingRow}>
                        {/*
                      A header that folds (#2877). Folded, it keeps every
                      channel with something new in view under it (#6053),
                      so it carries no count of its own. A long press opens
                      its menu: fold it, or every section at once.
                      The header role keeps each section on the screen
                      reader's headings rotor. A header has no button trait,
                      and iOS never announces "collapsed", so the label says
                      whether the section is folded and the hint says what a
                      double-tap does.
                    */}
                        <PressableRow
                          accessibilityRole="header"
                          accessibilityState={{ expanded: !section.collapsed }}
                          accessibilityLabel={
                            section.collapsed
                              ? `${section.label}, folded`
                              : section.label
                          }
                          accessibilityHint={
                            section.collapsed
                              ? "Double-tap to show all its channels."
                              : "Double-tap to fold this section."
                          }
                          accessibilityActions={headingMenuActions(
                            section.key,
                            section.label,
                            section.collapsed,
                          )
                            .slice(1)
                            .map(({ key, label }) => ({ name: key, label }))}
                          onAccessibilityAction={(event) =>
                            headingMenuActions(
                              section.key,
                              section.label,
                              section.collapsed,
                            )
                              .find(
                                (action) =>
                                  action.key === event.nativeEvent.actionName,
                              )
                              ?.run()
                          }
                          onPress={() =>
                            setSectionCollapsed({
                              sectionKey: section.key,
                              collapsed: !section.collapsed,
                            })
                          }
                          onLongPress={(event) =>
                            openItemMenu(
                              {
                                title: section.label,
                                actions: headingMenuActions(
                                  section.key,
                                  section.label,
                                  section.collapsed,
                                ),
                              },
                              {
                                pageY: event?.nativeEvent?.pageY,
                                trigger: focusReturnOf(event),
                              },
                            )
                          }
                          style={[styles.sectionHeader, styles.headingGrow]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[styles.heading, styles.headingInHeader]}
                          >
                            {section.label}
                          </Text>
                          {/* Drawn (the typed ▸ ▾ sat low and read as noise),
                            and beside the name, as Slack and Discord draw a
                            section's fold, so the heading's right side is
                            one column of controls down the list (owner pick
                            2026-11-13, #4679; it sat at the right edge
                            until then). The whole heading still folds. */}
                          <DisclosureGlyph
                            color={tokens.color.text.mutedForeground}
                            size={18}
                            direction={section.collapsed ? "right" : "down"}
                          />
                        </PressableRow>
                        {/* Outside the fold control, so a screen reader
                          reaches each as its own button. The filter comes
                          first, so the + is the last thing on every heading
                          and runs in one column down the list (#4679). */}
                        {index === 0 ? (
                          <ChannelFilterButton
                            menu={filterMenu}
                            active={filtersOn}
                            atEdge={!sectionHasNewChannel(section.key)}
                          />
                        ) : null}
                        {/* New channel (#3838): beside the Channels heading
                          and each category's, for `channels:manage`, as
                          Discord and Slack draw it. Never on Pinned. */}
                        {sectionHasNewChannel(section.key) ? (
                          <View style={styles.headingAction}>
                            <IconButton
                              label={
                                section.key === "channels"
                                  ? "New channel"
                                  : `New channel in ${section.label}`
                              }
                              onPress={() =>
                                openChannelForm({
                                  kind: "create",
                                  // The section key lowercases the id
                                  // (`categorySectionKey`); send the server's.
                                  categoryId: section.key.startsWith(
                                    "category:",
                                  )
                                    ? (categories.find(
                                        (c) =>
                                          `category:${c.id.toLowerCase()}` ===
                                          section.key,
                                      )?.id ?? null)
                                    : null,
                                })
                              }
                            >
                              <PlusGlyph
                                color={tokens.color.text.mutedForeground}
                                size={HEADING_PLUS_SIZE}
                              />
                            </IconButton>
                          </View>
                        ) : null}
                      </View>
                    </StickyHeader>,
                    line ||
                    section.rows.length > 0 ||
                    (section.key === "channels" &&
                      canCreateChannels &&
                      !section.collapsed) ? (
                      <View
                        key={`${section.key}:rows`}
                        style={[styles.section, styles.sectionRows]}
                      >
                        {line}
                        {section.rows.map(renderChannel)}
                        {section.key === "channels" &&
                        canCreateChannels &&
                        !section.collapsed ? (
                          <PressableRow
                            accessibilityRole="button"
                            accessibilityLabel="Create new channel"
                            testID="channel-list-new-channel-row"
                            onPress={() =>
                              openChannelForm({
                                kind: "create",
                                categoryId: null,
                              })
                            }
                            style={styles.newChannelRow}
                          >
                            <PlusGlyph
                              color={tokens.color.text.mutedForeground}
                              size={16}
                            />
                            <Text style={styles.newChannelRowLabel}>
                              New channel
                            </Text>
                          </PressableRow>
                        ) : null}
                      </View>
                    ) : null,
                  ];
                })}

            {arranged.emptiedByFilters ? (
              <InlineNote
                action={{
                  label: SHOW_ALL_CHANNELS_LABEL,
                  onPress: () =>
                    setSidebarFilter({ unread_only: false, hide_muted: false }),
                }}
              >
                {NO_MATCHING_CHANNELS}
              </InlineNote>
            ) : null}
          </>
        )}

        {channelForm ? (
          <ChannelFormSheet
            key={channelForm.key}
            ref={channelFormRef}
            mode={channelForm.mode}
            categories={categories}
            onSubmit={submitChannelForm}
            accessOptions={accessOptions}
            accessOptionsState={accessOptionsStateOf(accessOptionsQuery)}
          />
        ) : null}
        {/* Only an officer can delete, so only theirs carries the sheet. */}
        {canManageChannels ? (
          <DeleteChannelSheet
            ref={deleteSheetRef}
            channel={deleteTarget}
            onDelete={async (channelId) => {
              await deleteChannel.mutateAsync(channelId);
            }}
          />
        ) : null}
        <ChannelActionsMenu
          target={menuTarget}
          onClose={closeMenu}
          onAction={(key) => runMenuAction(key)}
          {...menuWrites}
        />
      </ScreenShell>
    </ScreenScrollWatchProvider>
  );
  return (
    <SwipeClaimProvider value={swipeClaim}>
      <GestureDetector gesture={swipeForward}>
        <View style={styles.swipeArea} collapsable={false}>
          {screen}
        </View>
      </GestureDetector>
    </SwipeClaimProvider>
  );
}

/** A heading's + (New channel), a step under the row glyphs' 20. */
const HEADING_PLUS_SIZE = 18;

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // The swipe's touch area: the whole screen, under its overlays.
    swipeArea: { flex: 1 },
    // The last thing on a heading: its glyph's right edge sits on the
    // gutter, like the rows' trailing badges under it, so every heading's +
    // is in one column (#4679).
    headingAction: {
      width: tokens.touch.minimum,
      alignItems: "center",
      justifyContent: "center",
      marginRight: -(tokens.touch.minimum - HEADING_PLUS_SIZE) / 2,
    },
    headerActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
    section: {
      gap: tokens.spacing.xs,
    },
    // A channel row and its thread rows, spaced as the section spaces rows.
    rowGroup: {
      gap: tokens.spacing.xs,
    },
    // Where a New unreads pill landed, for a moment (#6045): the raised step
    // a pressed row takes, no motion.
    jumpLit: {
      backgroundColor: tokens.color.surface.card,
      borderRadius: tokens.radius.chip,
    },
    // The rows under a pinned heading: the shell spaces its children by `md`,
    // and a heading sits `xs` above its own rows, as it did inside a section.
    sectionRows: {
      marginTop: tokens.spacing.xs - tokens.spacing.md,
    },
    // A section heading (2026-11-07): sentence case, a step above the rows'
    // caption and in their own brightness, so a Discord category's name reads
    // as a name. The old uppercase caption in the muted grey was the dimmest
    // thing on a dim screen.
    heading: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.mutedForeground,
    },
    // The fold header takes the rows' `gutterBleed`, so its name lines up
    // with the rows' sigils.
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      minHeight: tokens.touch.minimum,
      ...gutterBleed(tokens),
    },
    // Inside the fold control the label is as wide as its name, so the
    // chevron sits beside it, and gives up width to the chevron and the
    // badge when the name is long.
    headingInHeader: {
      flexShrink: 1,
    },
    headingRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    headingGrow: {
      flex: 1,
    },
    // The same caption as a folding header, on the same row height, without
    // the chevron: nothing here folds.
    plainHeading: {
      flex: 1,
      marginBottom: 0,
      minHeight: tokens.touch.minimum,
      textAlignVertical: "center",
      lineHeight: tokens.touch.minimum,
    },
    filterLine: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      marginTop: -tokens.spacing.xs,
      marginBottom: tokens.spacing.xs,
    },
    filterLineText: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    filterLineAction: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.foreground,
      textDecorationLine: "underline",
    },
    unreadWarning: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.semantic.warning,
    },
    newChannelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.sm,
      minHeight: tokens.touch.minimum,
    },
    newChannelRowLabel: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
    },
  });
}
