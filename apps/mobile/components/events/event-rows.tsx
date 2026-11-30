import { StyleSheet, Text, View } from "react-native";
import {
  formatContinuingRowTime,
  formatEventRowTime,
  formatPoints,
} from "@repo/formatting";
import {
  eventNowPill,
  useEventHue,
  useRequiredOfViewer,
} from "@repo/hooks";
import {
  CHECK_IN_OPEN_LABEL,
  EVENT_PAGE_COPY,
  EVENT_TENTATIVE_LABEL,
  eventTakesAttendance,
} from "@repo/validation";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { SignetTokens } from "@repo/theme/signet";
import { ForwardGlyph } from "@/components/control-glyphs";
import {
  LEAD_TILE_GLYPH,
  LeadTile,
  leadRowStyles,
} from "@/components/lead-tile";
import { gutterBleed, PressableRow } from "@/components/list-section";
import {
  itemMenuAccessibility,
  longPressOf,
  type ItemMenuHandle,
} from "@/components/item-actions-menu";
import { NavGlyph } from "@/components/nav-glyph";
import { HairlineChip } from "@/components/status-chip";
import { checkInOpenFor } from "@/lib/events/format";
import { EventNowPill } from "@/components/now-card";
import type { EventRow } from "@/lib/events/select";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * The s06 event row, under the picked day on the Calendar's month (#3823;
 * the List and its next-event card went in #5310).
 *
 * The day is the heading above them ("Tomorrow", `formatDayHeading`), so a row
 * says only its times, start to end. The board's date block ("THU / 14") went with the day
 * headings: under a "Thursday" heading it said the day twice (#3707).
 *
 * A series row carries how often it meets after the name, muted:
 * "Chapter · Every Sunday".
 */

/**
 * Start to end, "7:00 – 9:00 PM", as web's agenda row says it: a member
 * deciding whether to go wants to know when it lets out (2026-11-19). An
 * all-day or time-TBD event says so instead ("All day", "Time TBD", or a
 * span's days, #6098), never its stored midnights.
 */
function clockOf(
  event: EventRow,
  now: Date,
  continuing = false,
): string | null {
  // Carried onto today from the day it started (#5879): since when, and
  // until when, as web's row says it.
  return (
    (continuing ? formatContinuingRowTime(event, now) : null) ??
    formatEventRowTime(event, now)
  );
}

function accessibilityLabelOf(event: EventRow, cadence: string | null) {
  return [
    `Open ${event.name}`,
    cadence,
    event.is_tentative ? EVENT_TENTATIVE_LABEL.toLowerCase() : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function useCheckInOpen(event: EventRow, now: Date): boolean {
  return checkInOpenFor(event, now);
}

/** The name, with a series' cadence after it in the muted caption colour. */
function EventName({
  event,
  cadence,
  style,
  numberOfLines,
}: {
  event: EventRow;
  cadence: string | null;
  style: object;
  numberOfLines?: number;
}) {
  const { tokens } = useFrappTheme();
  const styles = createEventRowStyles(tokens);
  return (
    <Text numberOfLines={numberOfLines} style={style}>
      {cadence ? (
        <>
          {event.name}
          <Text style={styles.cadence}>{` · ${cadence}`}</Text>
        </>
      ) : (
        event.name
      )}
    </Text>
  );
}

/**
 * Any other event: on the floor with a hairline between rows, in the one row
 * anatomy (`spec/ui/mobile/patterns.md` § Rows): the Events glyph in a lead
 * tile, the name, a meta line, then the drawn chevron of a row that opens.
 * It is the row Activity's To do draws for the same event, so an event has
 * one shape on both tabs (owner pick 2026-11-13, #4679; until then the row
 * was two lines of text with nothing that said it opened).
 *
 * Points move into the meta line, as web writes them ("7:00 – 9:00 PM · Great
 * Room · 10 points", `formatPoints`: a count read as text is written out; a chip
 * says "+10 pts"), and Mandatory sits before the chevron, so a row is one
 * line of chips at most.
 */
export function EventRowFlat({
  event,
  cadence,
  now,
  continuing = false,
  isFirst,
  onPress,
  menu = null,
}: {
  event: EventRow;
  cadence: string | null;
  now: Date;
  /** Listed under today while it runs on from an earlier day (#5879). */
  continuing?: boolean;
  isFirst: boolean;
  onPress: () => void;
  /** The event's long-press menu (`useEventMenu`, #5492), or none. */
  menu?: ItemMenuHandle | null;
}) {
  const { tokens } = useFrappTheme();
  const styles = createEventRowStyles(tokens);
  const required = useRequiredOfViewer()(event.attendance);
  const meta = [
    clockOf(event, now, continuing),
    event.location,
    // Points only where there is something to attend (#6098), as web's row.
    eventTakesAttendance(event) && event.point_value
      ? formatPoints(event.point_value)
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const isOpen = useCheckInOpen(event, now);
  // Never "Ended" here: the day and time already say when it was.
  const live = eventNowPill(event, now)?.live === true;

  return (
    <PressableRow
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabelOf(event, cadence)}
      accessibilityHint="View event details and check in."
      onPress={onPress}
      onLongPress={longPressOf(menu)}
      {...itemMenuAccessibility(menu)}
      style={[styles.leadRow, isFirst ? null : styles.flatDivider]}
    >
      <EventLeadTile eventTypeId={event.event_type_id} />
      <View style={styles.body}>
        <EventName
          event={event}
          cadence={cadence}
          numberOfLines={1}
          style={styles.leadTitle}
        />
        {meta ? (
          <Text numberOfLines={1} style={styles.meta}>
            {meta}
          </Text>
        ) : null}
        {isOpen ? (
          <Text style={styles.openNow}>{CHECK_IN_OPEN_LABEL}</Text>
        ) : null}
        {/* On right now (#5781): the event page's "Now · until 10:25 PM"
            pill, as web's Calendar row wears it. */}
        {live ? (
          <View style={styles.nowPill}>
            <EventNowPill event={event} now={now} />
          </View>
        ) : null}
      </View>
      {/* Tentative is a status, not an alarm (#6098): the same neutral
          hairline chip, before Required. */}
      {event.is_tentative ? (
        <HairlineChip label={EVENT_TENTATIVE_LABEL} />
      ) : null}
      {/* Hairline, as web's row draws it (#3822, #4132): required of this
          viewer, by default or by a role of theirs (`useRequiredOfViewer`). */}
      {required ? <HairlineChip label={EVENT_PAGE_COPY.required} /> : null}
      <ForwardGlyph color={tokens.color.text.mutedForeground} />
    </PressableRow>
  );
}

/**
 * What leads an event's row under a day heading: the Events glyph, as
 * Activity's row leads one (`ACTIVITY_GLYPH_NAV.event`), on a tile in the
 * event type's hue, or sky for an event with no type (#5311, Paul: "events
 * also could like inherit some color"). Painted at avatar strength, as
 * Notifications' tiles are (`LeadTile`'s `hue`). Not the date block: the
 * heading above the row already says the day.
 */
function EventLeadTile({ eventTypeId }: { eventTypeId: string | null }) {
  const hue = useEventHue()(eventTypeId);
  return (
    <LeadTile size="lead" hue={hue} testID="event-lead-tile">
      <NavGlyph paths={NAV_GLYPHS.events} color={hue} size={LEAD_TILE_GLYPH} />
    </LeadTile>
  );
}

export function createEventRowStyles(tokens: SignetTokens) {
  const lead = leadRowStyles(tokens);
  return StyleSheet.create({
    flatRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.md,
      minHeight: tokens.touch.minimum,
      paddingVertical: tokens.spacing.md,
      // Square and hairline-split like the Directory's member rows, so it
      // bleeds the same way: content on the gutter line, press feedback clear
      // of it.
      ...gutterBleed(tokens, { rounded: false }),
    },
    flatDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: tokens.color.border.hairline,
    },
    // A row that leads with a 40pt tile (`patterns.md` § Rows): the frame
    // Activity's row takes (`leadRowStyles`), where a row of text alone
    // takes the medium padding step.
    leadRow: {
      ...lead.row,
      ...gutterBleed(tokens, { rounded: false }),
    },
    // The row's title: the label role, as every tile row's is.
    leadTitle: lead.title,
    // After the name, in the title's size at the regular weight (a weight is
    // its own Figtree family).
    cadence: {
      fontFamily: typeRole(tokens.typography.role.body).fontFamily,
      color: tokens.color.text.mutedForeground,
    },
    // The text column beside a row's tile.
    body: lead.text,
    meta: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    // The pill sizes to its words, not the text column.
    nowPill: {
      alignSelf: "flex-start",
      marginTop: tokens.spacing.xs,
    },
    openNow: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.semantic.success,
    },
  });
}
