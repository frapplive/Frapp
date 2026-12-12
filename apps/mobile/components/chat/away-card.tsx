import { Pressable, StyleSheet, Text, View } from "react-native";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import type { SignetTokens } from "@repo/theme/signet";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { eyebrowStyle } from "@/components/eyebrow";
import { LEAD_TILE_GLYPH, LeadTile } from "@/components/lead-tile";
import { NavGlyph } from "@/components/nav-glyph";
import type { AwayRow } from "@/lib/chat/away-updates";
import { pageSurfaces } from "@/lib/surfaces";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * "While you were away" at the top of Chat home (#5464; Paul picked the Chat
 * tab on 2026-11-18). After hours away, the few conversations that matter
 * since: a mention first, then announcements, then the busiest. Slack's
 * catch-up and Activity are the comparables.
 *
 * Show, don't write: each row is a tile in its kind's colour (mention red,
 * announcements house gold, a busy channel info blue), the channel, and its
 * last message as the channel list draws it. Only a mention carries a count,
 * the red badge, since a plain unread channel carries no number
 * (`foundations.md` §5). Pressing a row opens the channel. The card leaves
 * once its channels are read, or on its close mark.
 */
export function AwayCard({
  rows,
  sinceLabel,
  onOpen,
  onClose,
  onCatchUp,
  onOpenEvents,
  onOpenTasks,
}: {
  rows: readonly AwayRow[];
  sinceLabel: string;
  onOpen: (channelId: string) => void;
  onClose: () => void;
  /** One-tap Catch me up on the top away channel when AI catch-up is enabled. */
  onCatchUp?: () => void;
  /** Quick link to upcoming chapter events when the events module is enabled. */
  onOpenEvents?: () => void;
  /** Quick link to chapter tasks when the tasks module is enabled. */
  onOpenTasks?: () => void;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  // Inside Chat home's swipe, a press from the swipe's touch is dropped: a
  // row spans the card, so a slide never leaves it (`lib/swipe-claim.ts`).
  const open = useGuardedBySwipe(onOpen);
  const close = useGuardedBySwipe(onClose);
  const catchUp = useGuardedBySwipe(onCatchUp);
  const openEvents = useGuardedBySwipe(onOpenEvents);
  const openTasks = useGuardedBySwipe(onOpenTasks);
  const hasFooter = Boolean(onCatchUp || onOpenEvents || onOpenTasks);
  return (
    <View style={styles.card} testID="chat-away-card">
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.eyebrow}>While you were away</Text>
          <Text numberOfLines={1} style={styles.since}>
            {sinceLabel}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={12}
          onPress={close}
          testID="chat-away-close"
          style={({ pressed }) => [styles.close, pressed && styles.pressed]}
        >
          <Text style={styles.closeMark}>×</Text>
        </Pressable>
      </View>
      {rows.map((row, index) => {
        const hue =
          row.kind === "mention"
            ? tokens.color.semantic.mention
            : row.kind === "announcement"
              ? tokens.color.gold.askText
              : tokens.color.semantic.infoText;
        return (
          <Pressable
            key={row.channelId}
            accessibilityRole="button"
            accessibilityLabel={
              row.kind === "mention"
                ? `#${row.name}, ${row.mentions} ${row.mentions === 1 ? "mention" : "mentions"}`
                : `#${row.name}, new messages`
            }
            onPress={() => open?.(row.channelId)}
            testID={`chat-away-row-${row.channelId}`}
            style={({ pressed }) => [
              styles.row,
              index > 0 && styles.rowRule,
              pressed && styles.pressed,
            ]}
          >
            <LeadTile size="lead" on="card" hue={hue}>
              <NavGlyph
                paths={NAV_GLYPHS.chat}
                color={hue}
                size={LEAD_TILE_GLYPH}
              />
            </LeadTile>
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={styles.name}>
                #{row.name}
              </Text>
              {row.preview ? (
                <Text numberOfLines={1} style={styles.preview}>
                  {row.preview}
                </Text>
              ) : null}
            </View>
            {row.kind === "mention" ? (
              // The one count badge: being addressed (`foundations.md` §5).
              // A plain unread channel carries no number.
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {row.mentions > 99 ? "99+" : row.mentions}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
      {hasFooter ? (
        <View style={styles.footer} testID="chat-away-actions">
          {onCatchUp ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Catch me up"
              onPress={catchUp}
              testID="chat-away-catch-up"
              style={({ pressed }) => [
                styles.catchUpPill,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.catchUpText}>Catch me up</Text>
            </Pressable>
          ) : null}
          {onOpenEvents ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Upcoming events"
              onPress={openEvents}
              testID="chat-away-events"
              style={({ pressed }) => [
                styles.modulePill,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.moduleText}>Upcoming events</Text>
            </Pressable>
          ) : null}
          {onOpenTasks ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tasks"
              onPress={openTasks}
              testID="chat-away-tasks"
              style={({ pressed }) => [
                styles.modulePill,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.moduleText}>Tasks</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  const surfaces = pageSurfaces(tokens);
  return StyleSheet.create({
    card: {
      borderRadius: tokens.radius.card,
      borderWidth: 1,
      borderColor: tokens.color.border.hairline,
      backgroundColor: surfaces.card,
      paddingVertical: tokens.spacing.sm,
    },
    head: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xs,
    },
    headText: { flex: 1, minWidth: 0, gap: 2 },
    eyebrow: {
      ...eyebrowStyle(tokens),
      color: tokens.color.text.muted,
    },
    since: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    close: { paddingHorizontal: tokens.spacing.xs },
    closeMark: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.mutedForeground,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      paddingHorizontal: tokens.spacing.lg,
      paddingVertical: tokens.spacing.sm,
      minHeight: 56,
    },
    rowRule: {
      borderTopWidth: 1,
      borderTopColor: tokens.color.border.hairline,
    },
    rowText: { flex: 1, minWidth: 0, gap: 2 },
    name: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    preview: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    badge: {
      backgroundColor: tokens.color.semantic.mention,
      minWidth: 24,
      height: 24,
      borderRadius: 12,
      paddingHorizontal: 7,
      alignItems: "center",
      justifyContent: "center",
    },
    footer: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: tokens.spacing.xs + 2,
      paddingHorizontal: tokens.spacing.lg,
      paddingTop: tokens.spacing.sm,
      borderTopWidth: 1,
      borderTopColor: tokens.color.border.hairline,
    },
    catchUpPill: {
      paddingHorizontal: tokens.spacing.sm + 4,
      paddingVertical: tokens.spacing.xs + 2,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.gold.askText,
      backgroundColor: tokens.color.surface.card,
    },
    catchUpText: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.gold.askText,
    },
    modulePill: {
      paddingHorizontal: tokens.spacing.sm + 2,
      paddingVertical: tokens.spacing.xs + 2,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: tokens.color.border.control,
      backgroundColor: tokens.color.surface.card,
    },
    moduleText: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.foreground,
    },
    badgeText: {
      ...typeRole(tokens.typography.role.caption),
      fontWeight: "700",
      color: tokens.color.semantic.mentionForeground,
    },
    pressed: { opacity: 0.7 },
  });
}
