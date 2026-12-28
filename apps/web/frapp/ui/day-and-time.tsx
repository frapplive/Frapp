"use client";

import { DateField } from "@repo/ui/web/date-field";
import { Field } from "@repo/ui/web/field";
import { TimeField } from "@repo/ui/web/time-field";

/**
 * A day and a time picked side by side, for one moment: when a message goes,
 * when a vote closes. The day takes the width its words need, because one cut
 * short ("Thursday, Dec...") can't be checked. The time takes what is left,
 * with what is wrong under it, and goes under the day where both don't fit.
 */
export function DayAndTime({
  labels,
  date,
  time,
  days,
  onDate,
  onTime,
  anchor,
  problem,
}: {
  labels: { date: string; time: string };
  /** `YYYY-MM-DD` and `HH:MM`, each empty until it is picked. */
  date: string;
  time: string;
  /** The first and last day that can be picked. */
  days: { first: string; last: string };
  onDate: (date: string) => void;
  onTime: (time: string) => void;
  /** Where the times open while none is picked: "09:00". */
  anchor?: string;
  /** What is wrong with the moment. Said once both are picked. */
  problem: string | null;
}) {
  return (
    <div className="fr:flex fr:flex-wrap fr:gap-3">
      <Field label={labels.date}>
        <DateField
          value={date || null}
          onChange={onDate}
          min={days.first}
          max={days.last}
        />
      </Field>
      <div className="fr:w-min fr:grow">
        <Field label={labels.time} error={date && time ? problem : null}>
          {/* As wide as the time, not as the room kept for what is wrong. */}
          <div className="fr:self-start">
            <TimeField value={time || null} onChange={onTime} anchor={anchor} />
          </div>
        </Field>
      </div>
    </div>
  );
}
