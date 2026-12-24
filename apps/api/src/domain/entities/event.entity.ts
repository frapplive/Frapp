import type { GeofenceCoordinate } from './geofence.entity';
import type {
  EventAgendaItem,
  EventAttachment,
  EventAttendancePicks,
  EventAttendanceStatus,
  EventTiming,
} from '@repo/validation';

export interface Event {
  id: string;
  chapter_id: string;
  name: string;
  description: string | null;
  location: string | null;
  /**
   * For a dated event (`timing` all_day or time_tbd), the saving request's
   * local-midnight bounds of its days, so range reads keep finding it; the
   * apps show `start_date`/`end_date` instead (#6098).
   */
  start_time: string;
  end_time: string;
  /**
   * `timed` (every event before #6098), `all_day` (whole days, possibly
   * several) or `time_tbd` (one day, time not set). The rules are
   * `event-timing.ts` in `@repo/validation`.
   */
  timing: EventTiming;
  /** First day of a dated event, `YYYY-MM-DD` with no zone; null when timed. */
  start_date: string | null;
  /** Last day (inclusive) of a dated event; null when timed. */
  end_date: string | null;
  /** The event might not happen: a status rather than words in the name. */
  is_tentative: boolean;
  /**
   * On the calendar for information: nobody checks in, earns points or is
   * marked absent. Its points are 0 and it requires no one.
   */
  calendar_only: boolean;
  point_value: number;
  is_mandatory: boolean;
  recurrence_rule: string | null;
  parent_event_id: string | null;
  /**
   * Who the event is for, by role (`spec/behavior/events.md` § Attendance by
   * role; the rule is `eventAttendanceFor` in `@repo/validation`). Roles that
   * must attend; `optional_role_ids` are invited, `excluded_role_ids` are not.
   */
  required_role_ids: string[] | null;
  optional_role_ids: string[] | null;
  excluded_role_ids: string[] | null;
  /**
   * Members named one by one (#6304), `users.id`: required, invited, left
   * out. A person's own answer beats every role's. Not null on the table;
   * optional here so a row from before the columns, or a fixture, still fits.
   */
  required_user_ids?: string[];
  optional_user_ids?: string[];
  excluded_user_ids?: string[];
  /**
   * Whether a member holding none of the listed roles is invited. When it is,
   * `is_mandatory` says whether they must attend.
   */
  others_invited: boolean | null;
  /**
   * What the event asks of a member holding none of `base_role_ids` (#8816);
   * null asks what it asks of everyone else. Both are written together, when
   * an event is made for everyone, so the rule reads off the event alone.
   * Optional here, as `unheld_role_ids` is, so a fixture still fits.
   */
  no_base_role?: EventAttendanceStatus | null;
  base_role_ids?: string[] | null;
  /**
   * Roles whose holders see this event for everyone but aren't held to it:
   * Alumni, on events made before the Events switches (#8816). Empty on every
   * later one.
   */
  unheld_role_ids?: string[] | null;
  /**
   * What the officer picked when the event names a tier (`tier:<id>` entries
   * beside role ids), else `null`. The database rewrites the three role lists
   * from it (`events_expand_attendance_picks`), so they always hold the
   * effective role ids and nothing else reads this but the editors.
   */
  attendance_picks: EventAttendancePicks | null;
  notes: string | null;
  /**
   * Optional check-in geofence: the polygon a member must be standing inside for
   * a check-in to be accepted (`spec/ui/mobile/patterns.md` § QR check-in — the
   * zone, not the rotating code, is the anti-proxy control).
   *
   * `null` means the event has no geofence and check-in skips the zone test.
   * A **malformed** value is not the same thing and must fail closed — validate
   * with `isValidZone` (`domain/utils/geofence.ts`) rather than truthiness.
   */
  check_in_zone: GeofenceCoordinate[] | null;
  /** Human-readable name for `check_in_zone`, rendered on the s18 status line. */
  check_in_zone_name: string | null;
  /**
   * Minutes before `start_time` that check-in opens (0–120, default 10;
   * `spec/behavior/events.md` § Check-In). The window is
   * `checkInWindowBounds` in `@repo/validation`.
   */
  check_in_opens_minutes: number;
  /**
   * The idempotency key of the `POST /v1/events` that made this row (#3984):
   * a repeat of that create, same chapter and same key, answers with this row
   * and writes nothing new. `null` on every create that sent none. Optional
   * only because a row built in code before its insert has none.
   */
  client_message_id?: string | null;
  /**
   * The chapter's event type this was made as (`event_types`, #3730), or
   * `null`. The type only filled in the form: the event's own `point_value`
   * and `is_mandatory` are what count. Deleting the type clears this.
   */
  event_type_id: string | null;
  /**
   * Who made the event: the caller of `POST /v1/events`, copied onto a
   * series' generated occurrences. `null` for events made before it was
   * recorded (#3897) and for rows written outside that route.
   */
  created_by: string | null;
  /**
   * This meeting's agenda, in order (#4934): short items whoever can edit the
   * event writes and checks off. Belongs to this one meeting, never to a
   * series: a new occurrence starts with none, and only a rebuilt meeting
   * inherits the one it replaces (`delete_replaced_occurrences`).
   */
  agenda: EventAgendaItem[];
  /**
   * Moves by one each time `agenda` changes, whoever writes it (a database
   * trigger, #6483). A save that names the revision it was edited from is
   * refused once it has moved, so a stale copy can't drop another officer's
   * change.
   */
  agenda_revision: number;
  /**
   * Titled links and Chapter Files documents for this meeting (#4934), owned
   * the same way as `agenda`.
   */
  attachments: EventAttachment[];
  /**
   * The chat channel whose header shows this event (#7689): an officer's
   * pick, or the channel the event was made from. `null` (and absent on a
   * row read before the column) means the same people rule decides, live
   * (`event-channel.ts`).
   */
  shows_in_channel_id?: string | null;
  created_at: string;
}
