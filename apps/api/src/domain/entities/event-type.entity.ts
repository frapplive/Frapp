/**
 * One of a chapter's kinds of event (`event_types`, #3730): "Chapter meeting",
 * "Philanthropy", "Work party".
 *
 * A type carries the points and attendance an event of that kind starts from.
 * Picking one in the New event form copies them onto the event, which keeps
 * its own values from then on: editing a type never rewrites events already
 * made. `position` orders the chapter's list, lowest first.
 */
export interface EventType {
  id: string;
  chapter_id: string;
  name: string;
  /** Points for attending an event of this type, `0 … POINTS_ADJUSTMENT_MAX`. */
  point_value: number;
  /** Whether everyone must attend an event of this type. */
  is_mandatory: boolean;
  /**
   * The type's hue on Activity and the Calendar (#5311), one of
   * `EVENT_TYPE_HUES`, or null when nobody picked one: clients then give it
   * the chapter's next unused hue (`eventTypeHues` in `@repo/validation`).
   */
  color: string | null;
  /**
   * The type's colour in the new look (#6449): a key of
   * `EVENT_TYPE_COLOR_KEYS` (`@repo/validation`), whose values are
   * `eventTypeColor` in `@repo/theme/tokens`. Every type carries one: a new
   * type takes the key its chapter wears least unless the officer picks.
   * Separate from `color`, which only the legacy screens read.
   */
  color_key: string;
  /**
   * Whether a host's mark at an event of this type earns study hours (#8758).
   * Read from the type, never copied onto the event: the hours themselves are
   * kept on each mark (`EventAttendance.study_minutes`).
   */
  counts_study_hours: boolean;
  position: number;
  created_at: string;
  updated_at: string;
}
