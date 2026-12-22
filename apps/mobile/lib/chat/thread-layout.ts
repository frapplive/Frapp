export interface RowPlacement {
  /** Draw the avatar and author line (`components.md` §11 § Grouping). */
  startsRun: boolean;
  /** The run's last row: Bubbles' avatar goes under it (§11 § Bubbles). */
  endsRun: boolean;
  /** Draw a day divider above the row. */
  startsDay: boolean;
}
