export interface RowPlacement {
  /** Draw the avatar and author line. */
  startsRun: boolean;
  /** The run's last row: Bubbles' avatar goes under it. */
  endsRun: boolean;
  /** Draw a day divider above the row. */
  startsDay: boolean;
}
