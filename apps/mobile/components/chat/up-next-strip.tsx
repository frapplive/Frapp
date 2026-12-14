import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { formatEventRelativeWhen, formatEventWhenOr } from "@repo/formatting";
import { useNowDate } from "@repo/hooks";
import {
  formatDayWord,
  formatDueDate,
  formatEventTime,
  isDueUrgent,
  selectNextEvent,
  selectNextTask,
} from "@repo/hooks/up-next";

export {
  formatDayWord,
  formatDueDate,
  formatEventTime,
  isDueUrgent,
  selectNextEvent,
  selectNextTask,
};
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { eyebrowStyle } from "@/components/eyebrow";
import { ForwardGlyph } from "@/components/control-glyphs";
import { LEAD_TILE_GLYPH, LeadTile } from "@/components/lead-tile";
import {
  ListSection,
  listRowHint,
  PressableRow,
} from "@/components/list-section";
import { NavGlyph } from "@/components/nav-glyph";

/**
 * The UP NEXT strip at the top of Chat home (s04), under the "While you
 * were away" card when that shows (#5464).
 *
 * `spec/ui/mobile/navigation.md` § Global entries outside the tab bar — "the
 * next event and the nearest due task as compact rows, each tapping through
 * to its detail… It is a pulse affordance: chat is home, so the one glanceable
 * 'what's next' surface rides above the channel list rather than living in a
 * Home tab."
 *
 * One card holding two rows (#4610, step 3), each the Activity row's frame:
 * the kind's glyph in a lead tile, the title on its own line, when and where
 * on the line under it, and the chevron of a row that opens something. Until
 * then the board's drawing held (`canvas-screens.dc.html:117-131`): two bare
 * rows on the screen background, a 20pt glyph, the title and its context on
 * one line and the time trailing. On a phone that line cut most titles mid
 * word ("Circulate the chapter meeting agen"), and nothing about the rows said
 * they could be pressed. Google Calendar's schedule and Slack's Later list
 * give a title its own line for the same reason.
 *
 * The glyphs are the shared nav set's Events and Tasks shapes, neutral: the
 * shape says at a glance whether a row is an event or a task. The event's
 * time is the foreground text and its place is muted; an overdue task's due
 * line is `semantic.destructive`, which is the drawn danger red, **not** the
 * mention red `#E5484D`, which `foundations.md:67` reserves for direct
 * address alone.
 *
 * The two rows render independently: a chapter with events but no open tasks
 * still gets its event row. With neither, the strip renders nothing at all
 * rather than an empty-state card — it is chrome above the real content, and an
 * "everything is clear" card would push the channel list down to say nothing.
 *
 * Nothing here takes the chapter accent: row icons, labels and times are
 * neutral (foundations.md §6, "Where the accent goes", 2026-11-05).
 */

export interface UpNextStripProps {
  events: unknown;
  tasks: unknown;
  viewerUserId: string | null;
  /** Injected so the relative labels are deterministic under test. */
  now?: Date;
}

export function UpNextStrip({
  events,
  tasks,
  viewerUserId,
  now,
}: UpNextStripProps) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const router = useRouter();

  // One clock for both rows, so they cannot straddle a tick and disagree about
  // what "today" means. It is the shared ticking clock, not a time read once:
  // chat home is a tab that never unmounts, and a memoised `new Date()` froze
  // the strip at the moment it first mounted, so an event that had started
  // stayed UP NEXT and "Today" kept meaning that day until the app was killed.
  const clock = useNowDate();
  const at = now ?? clock;
  const event = useMemo(() => selectNextEvent(events, at), [events, at]);
  const task = useMemo(
    () => selectNextTask(tasks, viewerUserId),
    [tasks, viewerUserId],
  );

  if (!event && !task) return null;

  // A dated event by its day ("Tomorrow · All day"), never a midnight.
  const eventTime = event
    ? formatEventWhenOr(
        event,
        (start) => formatEventTime(start, at),
        (shape) => formatEventRelativeWhen(shape, at),
      )
    : "";
  const taskDue = task ? formatDueDate(task.due_date, at) : "";

  return (
    <View style={styles.strip}>
      <Text style={styles.eyebrow}>Up next</Text>

      <ListSection>
        {event ? (
          <PressableRow
            onCard
            accessibilityRole="button"
            accessibilityLabel={`${event.name}, ${eventTime}`}
            accessibilityHint={listRowHint(
              event.location,
              "Open event details.",
            )}
            // Carries the id since C2 (#994). C1 pushed the bare literal
            // because s07 was a hardcoded screen that could not consume one.
            // The `pathname:` object form is covered by `lib/routes.spec.ts`.
            onPress={() =>
              router.push({
                pathname: "/event-details",
                params: { id: event.id },
              })
            }
            style={styles.row}
          >
            <LeadTile size="lead" on="card" testID="up-next-event-tile">
              <NavGlyph
                paths={NAV_GLYPHS.events}
                color={tokens.color.text.mutedForeground}
                size={LEAD_TILE_GLYPH}
              />
            </LeadTile>
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={styles.rowTitle}>
                {event.name}
              </Text>
              <Text numberOfLines={1} style={styles.rowMeta}>
                <Text style={styles.eventTime}>{eventTime}</Text>
                {event.location ? ` · ${event.location}` : null}
              </Text>
            </View>
            <ForwardGlyph color={tokens.color.text.mutedForeground} />
          </PressableRow>
        ) : null}

        {task ? (
          <PressableRow
            onCard
            accessibilityRole="button"
            accessibilityLabel={`${task.title}, ${taskDue}`}
            accessibilityHint="Opens Activity, where your tasks are."
            onPress={() => router.navigate("/activity")}
            style={styles.row}
          >
            <LeadTile size="lead" on="card" testID="up-next-task-tile">
              <NavGlyph
                paths={NAV_GLYPHS.tasks}
                color={tokens.color.text.mutedForeground}
                size={LEAD_TILE_GLYPH}
              />
            </LeadTile>
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={styles.rowTitle}>
                {task.title}
              </Text>
              <Text
                numberOfLines={1}
                style={[
                  styles.rowMeta,
                  task.status === "OVERDUE" || isDueUrgent(task.due_date, at)
                    ? styles.dueUrgent
                    : null,
                ]}
              >
                {taskDue}
              </Text>
            </View>
            <ForwardGlyph color={tokens.color.text.mutedForeground} />
          </PressableRow>
        ) : null}
      </ListSection>
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    strip: {
      gap: tokens.spacing.sm,
    },
    // The shared eyebrow, as Chat home's section headings draw it.
    eyebrow: {
      ...eyebrowStyle(tokens),
      color: tokens.color.text.muted,
    },
    // The Activity row's frame inside a card: lead tile, two lines, chevron.
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      minHeight: tokens.touch.minimum,
      paddingHorizontal: tokens.spacing.md,
      paddingVertical: tokens.spacing.sm,
    },
    rowText: {
      flex: 1,
      minWidth: 0,
      gap: tokens.spacing.xs,
    },
    rowTitle: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    rowMeta: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    // When is the fact the strip exists for, so it reads a step above where.
    eventTime: {
      color: tokens.color.text.foreground,
    },
    dueUrgent: {
      color: tokens.color.semantic.destructive,
    },
  });
}
