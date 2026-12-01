import { useCallback, useEffect, useState } from "react";
import {
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BottomTabBarProps } from "expo-router/tabs";
import { GlassSurface } from "@/components/glass-surface";
import { QuickActionsPanel } from "@/components/quick-actions/quick-actions-panel";
import { useQuickActionsHost } from "@/components/quick-actions/quick-actions-host";
import { useQuickActions } from "@/components/quick-actions/use-quick-actions";
import { useActivityCountChip } from "@repo/hooks";
import { useAiSurfaces } from "@/lib/ai/availability";
import { MEMBER_STATUS_LABEL } from "@repo/hooks/member-status";
import { useOwnStatus } from "@/lib/account/own-status";
import { useActivityRereadOnTab } from "@/lib/activity/use-activity-reread";
import { useServesChapterFeatures } from "@/lib/tenant-kind";
import { TabLabel } from "@/components/tab-glyphs";
import {
  unreadConversationsSpoken,
  useUnreadConversationCount,
} from "@/lib/chat/unread-conversations";
import {
  channelUnreadMarkSpoken,
  useChannelUnreadMark,
} from "@/lib/chat/unread-channels";
import { useChapterBranding } from "@/lib/chapter-branding";
import {
  FLOATING_TAB_BAR,
  floatingTabBarBottom,
  floatingTabBarTop,
} from "@/lib/floating-chrome";
import { GLASS_PRESSED, GLASS_SCRIM } from "@/lib/glass-paint";
import { selectionHaptic } from "@/lib/haptics";
import type { QuickActionKey } from "@/lib/quick-actions";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { createUnreadDotStyles } from "@/components/unread-dot";

/**
 * The four tabs, in order (`spec/ui/mobile/navigation.md` § Tab bar): Chat,
 * Activity, Messages and You (#3839), since 2026-11-12 (#4610); the third
 * was Calendar (the `events` route) until #5310. The navigator holds only these (`app/(app)/(tabs)/_layout.tsx`);
 * every other screen is pushed on the stack above it and covers the bar
 * (`spec/ui/mobile/navigation.md` § Going back).
 */
export const TAB_ROUTES = ["index", "activity", "messages", "you"] as const;

/** The pill's radius: half its height, so its ends are round. */
const PILL_RADIUS = FLOATING_TAB_BAR.height / 2;
/** The drawn row inside the pill, and the active tab's capsule. */
const TAB_HEIGHT = FLOATING_TAB_BAR.height - 12;

/**
 * The tab bar (owner pick 2026-11-06, after Bevel's): a glass pill holding the
 * four tabs, and beside it a round glass + that is always there on a tab
 * screen. The + is New: it opens the panel above the bar, Frapp Intelligence's
 * field first for a member who has Ask, then the quick actions, and turns into
 * an X while it is open (`spec/ui/mobile/navigation.md` § Quick actions; #5983,
 * Paul's decision 2 on #5943).
 *
 * From #4702 (2026-11-13) until #5983 a Frapp Intelligence bar sat above both
 * on all four tabs, and reading down a tab folded the tabs to a round so the
 * bar could join their row (#4904). The bar went with decision 2, and the
 * fold, which existed only to bring the bar into the row, went with it.
 *
 * Drawn as the navigator's whole `tabBar`, over the screens rather than under
 * them: the root fills the window and lets touches through everywhere it draws
 * nothing, so the scrim can cover the screen while the panel is open.
 */
export function GlassTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const { tokens } = useFrappTheme();
  const { accent } = useChapterBranding();
  const { width } = useWindowDimensions();
  // Activity's tab carries the count of things waiting on the member
  // (`needs_you_count`), which More's Activity row carried before the screen
  // became a tab (#4610). It is a kept copy of the page's read (#6061): a
  // change of tab, a return to the tabs from a pushed screen or a return to
  // the app reads it again once it is two minutes old or the member has
  // written something since, and every visit to Activity reads it.
  // Not in a council, whose Activity tab is its home and reads no Activity
  // route (#5933): it would only be refused.
  const needsYou = useActivityCountChip({
    enabled: useServesChapterFeatures(),
  });
  // Messages' tab carries the count of conversations with anything unread,
  // which Chat home's Messages door carried until the tab replaced it (#5310).
  const unreadConversations = useUnreadConversationCount();
  const unreadConversationsLabel =
    unreadConversationsSpoken(unreadConversations);
  // Chat's tab carries a dot when a channel the member hasn't muted has
  // anything unread, and the count of mentions in mention red instead (#6469).
  const channelMark = useChannelUnreadMark();
  const channelMarkLabel = channelUnreadMarkSpoken(channelMark);
  const dotStyles = createUnreadDotStyles(tokens);
  const reduceMotion = useReducedMotion();
  const { shown, available, save, ready } = useQuickActions();
  // The status a member picked (#3845) shows on the You tab's avatar, so the
  // tab names it too. Online is the one nobody picks, so it says nothing.
  const own = useOwnStatus();
  const youStatus =
    own && own.status !== "online" ? MEMBER_STATUS_LABEL[own.status] : null;
  const { run, ask, sheets, notice } = useQuickActionsHost({
    events: available.includes("hostCheckIn"),
  });

  const focusedRoute = state.routes[state.index];
  useActivityRereadOnTab(focusedRoute.key, focusedRoute.name === "activity");

  const unreadConversationsBadge = capCount(unreadConversations);

  // Open on the tab it was opened from: moving to another tab closes it. The
  // close is kept, so coming back to the tab doesn't open it again (state
  // adjusted during render, as React's "storing information from previous
  // renders" does it, not in an effect).
  const [openOn, setOpenOn] = useState<string | null>(null);
  if (openOn !== null && openOn !== focusedRoute.key) setOpenOn(null);
  const open = openOn === focusedRoute.key;
  const [editing, setEditing] = useState(false);

  // The + turns into an X as the panel opens.
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, { duration: reduceMotion ? 0 : 240 }));
  }, [open, reduceMotion, turn]);

  const openPanel = useCallback(
    (startEditing = false) => {
      selectionHaptic();
      setEditing(startEditing);
      setOpenOn(focusedRoute.key);
    },
    [focusedRoute.key],
  );
  const closePanel = useCallback(() => setOpenOn(null), []);

  // Android's back leaves editing first, then closes the panel.
  useEffect(() => {
    if (!open) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (editing) setEditing(false);
        else closePanel();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open, editing, closePanel]);

  // Frapp Intelligence leads the panel only for a member who has Ask; the
  // server decides.
  const hasAsk = useAiSurfaces().ask;
  const askFromPanel = useCallback(() => {
    closePanel();
    ask();
  }, [closePanel, ask]);

  const runAction = useCallback(
    (key: QuickActionKey) => {
      closePanel();
      run(key);
    },
    [closePanel, run],
  );

  const bottomInset = useSafeAreaInsets().bottom;
  const barBottom = floatingTabBarBottom(bottomInset);
  // The panel and a confirmation sit this far above the window's bottom edge.
  const aboveBar = floatingTabBarTop(bottomInset) + FLOATING_TAB_BAR.actionGap;
  const pillRight =
    FLOATING_TAB_BAR.side +
    FLOATING_TAB_BAR.actionButton +
    FLOATING_TAB_BAR.actionGap;
  const panelWidth = width - FLOATING_TAB_BAR.side * 2;

  const plusStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${45 * turn.get()}deg` }],
  }));
  // The panel grows out of the + below it; with Reduce Motion it fades.
  const panelEntering = reduceMotion ? FadeIn.duration(120) : growFromPlus;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {sheets}
      {open ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          exiting={FadeOut.duration(150)}
          style={StyleSheet.absoluteFill}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close New"
            onPress={closePanel}
            style={[StyleSheet.absoluteFill, styles.scrim]}
          />
        </Animated.View>
      ) : null}

      {open ? (
        <Animated.View
          entering={panelEntering}
          exiting={FadeOut.duration(150)}
          style={[
            styles.panel,
            { left: FLOATING_TAB_BAR.side, bottom: aboveBar },
          ]}
          // Not accessibilityViewIsModal: that would hide the X and the
          // scrim from VoiceOver, its siblings. The escape gesture leaves
          // editing, then closes, as Android's back does.
          onAccessibilityEscape={() =>
            editing ? setEditing(false) : closePanel()
          }
        >
          <QuickActionsPanel
            shown={shown}
            available={available}
            width={panelWidth}
            editing={editing}
            canEdit={ready}
            onEditingChange={setEditing}
            onRun={runAction}
            onSave={save}
            onAsk={hasAsk ? askFromPanel : undefined}
          />
        </Animated.View>
      ) : null}

      {notice && !open ? (
        <Animated.View
          entering={FadeIn.duration(150)}
          exiting={FadeOut.duration(200)}
          pointerEvents="none"
          style={[styles.noticeRow, { bottom: aboveBar }]}
        >
          <GlassSurface style={styles.notice}>
            {/* Read out by the host's announceForAccessibility, on both
                    platforms, so no live region to say it twice. */}
            <Text
              style={[
                typeRole(tokens.typography.role.caption),
                { color: tokens.color.text.foreground },
              ]}
            >
              {notice}
            </Text>
          </GlassSurface>
        </Animated.View>
      ) : null}

      <View
        accessibilityRole="tablist"
        style={[
          styles.pillFrame,
          {
            left: FLOATING_TAB_BAR.side,
            width: width - FLOATING_TAB_BAR.side - pillRight,
            bottom: barBottom,
          },
        ]}
      >
        {/* GlassSurface clips to its own radius, so the pill's goes on it
                too, not only on the frame. */}
        <GlassSurface
          style={[StyleSheet.absoluteFill, { borderRadius: PILL_RADIUS }]}
        />
        <View style={styles.tabs}>
          {TAB_ROUTES.map((name) => {
            const route = state.routes.find(
              (candidate) => candidate.name === name,
            );
            if (!route) return null;
            const options = descriptors[route.key]?.options ?? {};
            const focused = focusedRoute.key === route.key;
            const color = focused ? accent : tokens.color.text.muted;
            const label = options.title ?? route.name;
            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={
                  name === "index" && channelMarkLabel
                    ? `${label}, ${channelMarkLabel}`
                    : name === "activity" && needsYou
                    ? `${label}, ${needsYou.spoken}`
                    : name === "messages" && unreadConversationsLabel
                      ? `${label}, ${unreadConversationsLabel}`
                      : name === "you" && youStatus
                        ? `${label}, ${youStatus}`
                        : label
                }
                testID={`tab-${route.name}`}
                onPress={() => {
                  const event = navigation.emit({
                    type: "tabPress",
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (!focused && !event.defaultPrevented) {
                    navigation.navigate(route.name, route.params);
                  }
                }}
                onLongPress={() =>
                  navigation.emit({
                    type: "tabLongPress",
                    target: route.key,
                  })
                }
                style={styles.tab}
              >
                {/* The active tab sits on a soft capsule, as iOS 26's own
                        bars draw it, under the accent glyph and bold label
                        (iconography.md §1 rule 2). */}
                {focused ? <View style={styles.activeCapsule} /> : null}
                {options.tabBarIcon?.({ focused, color, size: 24 })}
                {name === "index" && channelMark?.kind === "mentions" ? (
                  // Mention red, as Messages' count is: a mention addresses
                  // the member (foundations.md §5).
                  <View
                    testID="tab-chat-badge"
                    pointerEvents="none"
                    style={[
                      styles.badge,
                      { backgroundColor: tokens.color.semantic.mention },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: tokens.color.semantic.mentionForeground },
                      ]}
                    >
                      {capCount(channelMark.count)}
                    </Text>
                  </View>
                ) : null}
                {name === "index" && channelMark?.kind === "unread" ? (
                  // Plain unread is the rows' neutral dot, no number, as
                  // Slack's Home and Discord's server icon mark it.
                  <View
                    testID="tab-chat-dot"
                    pointerEvents="none"
                    style={[dotStyles.dot, styles.dot]}
                  />
                ) : null}
                {name === "activity" && needsYou ? (
                  // A count is not direct address, so it is house gold, never
                  // the accent or mention red (components.md § App bar chips),
                  // as the bell's count on Chat home is.
                  <View
                    testID="tab-activity-badge"
                    pointerEvents="none"
                    style={[
                      styles.badge,
                      { backgroundColor: tokens.color.gold.house },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: tokens.color.gold.onHouse },
                      ]}
                    >
                      {needsYou.label}
                    </Text>
                  </View>
                ) : null}
                {name === "messages" && unreadConversations > 0 ? (
                  // Mention red, as the Messages door's count was: a direct
                  // message addresses the member (foundations.md §5).
                  <View
                    testID="tab-messages-badge"
                    pointerEvents="none"
                    style={[
                      styles.badge,
                      { backgroundColor: tokens.color.semantic.mention },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        { color: tokens.color.semantic.mentionForeground },
                      ]}
                    >
                      {unreadConversationsBadge}
                    </Text>
                  </View>
                ) : null}
                <TabLabel focused={focused} color={color}>
                  {label}
                </TabLabel>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* The + keeps its place and size in every state, so whatever it
          opens can change without the bar moving. */}
      <GlassSurface
        style={[
          styles.plus,
          { right: FLOATING_TAB_BAR.side, bottom: barBottom },
        ]}
      >
        <Pressable
          // The Maestro flows tap the + by this id: open, its label is shared
          // with the scrim, whose center sits under the panel.
          testID="tab-plus"
          accessibilityRole="button"
          accessibilityLabel={open ? "Close New" : "New"}
          accessibilityHint={
            open
              ? undefined
              : hasAsk
                ? "Opens Frapp Intelligence and shortcuts to create and log things."
                : "Opens shortcuts to create and log things."
          }
          accessibilityState={{ expanded: open }}
          onPress={open ? closePanel : () => openPanel()}
          // Holding the + goes straight to editing the panel, once the
          // member's role is in hand (`useQuickActions().ready`).
          onLongPress={() =>
            open ? ready && setEditing(true) : openPanel(ready)
          }
          delayLongPress={400}
          style={({ pressed }) => [
            styles.plusPress,
            pressed && styles.plusPressed,
          ]}
        >
          <Animated.View style={plusStyle}>
            <Svg
              width={26}
              height={26}
              viewBox="0 0 24 24"
              fill="none"
              stroke={tokens.color.text.foreground}
              strokeWidth={2.2}
              strokeLinecap="round"
            >
              <Path d="M12 5v14M5 12h14" />
            </Svg>
          </Animated.View>
        </Pressable>
      </GlassSurface>
    </View>
  );
}

/** A badge's count, stopping at 99+ (P5). */
function capCount(count: number): string {
  return count > 99 ? "99+" : String(count);
}

/** The panel's entrance: from a third of its size at the +, to full. */
function growFromPlus() {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ scale: 0.4 }] },
    animations: {
      opacity: withTiming(1, { duration: 180 }),
      transform: [{ scale: withTiming(1, { duration: 240 }) }],
    },
  };
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: GLASS_SCRIM },
  noticeRow: {
    position: "absolute",
    left: FLOATING_TAB_BAR.side,
    right: FLOATING_TAB_BAR.side,
    alignItems: "center",
  },
  // A capsule sized to its line, the back capsule's height.
  notice: {
    minHeight: 36,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: "center",
  },
  panel: {
    position: "absolute",
    // Grows out of the + below it, at the panel's bottom right.
    transformOrigin: "bottom right",
  },
  pillFrame: {
    position: "absolute",
    height: FLOATING_TAB_BAR.height,
    borderRadius: PILL_RADIUS,
  },
  tabs: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 6,
  },
  badge: {
    position: "absolute",
    top: 4,
    left: "50%",
    marginLeft: 4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  // The unread dot sits where a badge's leading edge would, beside the glyph.
  dot: {
    position: "absolute",
    top: 6,
    left: "50%",
    marginLeft: 8,
  },
  badgeText: {
    ...typeRole({ size: 11, weight: 700 }),
    lineHeight: 14,
  },
  tab: {
    flex: 1,
    height: TAB_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  activeCapsule: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: TAB_HEIGHT / 2,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  plus: {
    position: "absolute",
    width: FLOATING_TAB_BAR.actionButton,
    height: FLOATING_TAB_BAR.actionButton,
    borderRadius: FLOATING_TAB_BAR.actionButton / 2,
  },
  plusPress: { flex: 1, alignItems: "center", justifyContent: "center" },
  plusPressed: { backgroundColor: GLASS_PRESSED },
});
