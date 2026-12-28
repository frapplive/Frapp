"use client";

import { DateField } from "../date-field/date-field.web";
import { Field } from "../field/field.web";
import { webLook } from "../look/web";
import { TimeField } from "../time-field/time-field.web";
import type { DayAndTimeLook } from "./day-and-time.look";
import { type DayAndTimeProps, problemShown } from "./day-and-time.model";

const uiClass = webLook<DayAndTimeLook>("day-and-time");

/**
 * A day and a time picked side by side, for one moment. The day takes the
 * width its words need, because one cut short ("Thursday, Dec...") can't be
 * checked. The time takes what is left, with what is wrong under it.
 */
export function DayAndTime(props: DayAndTimeProps) {
  const { labels, date, time, days, onDate, onTime, anchor } = props;
  return (
    <div className={uiClass("frame")}>
      <Field label={labels.date}>
        <DateField
          value={date || null}
          onChange={onDate}
          min={days.first}
          max={days.last}
        />
      </Field>
      <div className="fr:w-min fr:grow">
        <Field label={labels.time} error={problemShown(props)}>
          {/* As wide as the time, not as the room kept for what is wrong. */}
          <div className="fr:self-start">
            <TimeField value={time || null} onChange={onTime} anchor={anchor} />
          </div>
        </Field>
      </div>
    </div>
  );
}
