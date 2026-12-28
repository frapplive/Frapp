import type { DayRange } from "../month/month.model";

/**
 * A date is picked, never typed and never a native input. The pill reads the
 * day written out ("Saturday, December 12", with the year only when it is not
 * this one).
 *
 * A day is an ISO day (`YYYY-MM-DD`) in the person's own time zone, and all the
 * arithmetic is on calendar days, so none is lost to an offset or to a clock
 * change.
 */
export type DateFieldProps = DayRange & {
  /** The picked day, `YYYY-MM-DD`, or `null`. */
  value: string | null;
  onChange: (day: string) => void;
  /** What the date is, for a screen reader: "Due". Inside a `Field`, its label. */
  label?: string;
  /** What the dashed pill says while no day is picked: "Add a date". */
  placeholder?: string;
  disabled?: boolean;
  /** Frapp's guess at it, not yet anyone's. */
  dashed?: boolean;
  /** Today, for a test or a gallery that must not move. */
  now?: Date;
};
