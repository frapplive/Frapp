import { View } from "react-native";
import { DateField } from "../date-field/date-field.phone";
import { Field } from "../field/field.phone";
import { phoneLook } from "../look/phone";
import { TimeField } from "../time-field/time-field.phone";
import { dayAndTimeLook } from "./day-and-time.look";
import { type DayAndTimeProps, problemShown } from "./day-and-time.model";

const ui = phoneLook(dayAndTimeLook);

/** A day and a time picked side by side, for one moment. */
export function DayAndTime(props: DayAndTimeProps) {
  const { labels, date, time, days, onDate, onTime, anchor } = props;
  return (
    <View {...ui("frame")}>
      <Field label={labels.date}>
        <DateField
          label={labels.date}
          value={date || null}
          min={days.first}
          max={days.last}
          onChange={onDate}
        />
      </Field>
      <Field label={labels.time} error={problemShown(props)}>
        <TimeField
          label={labels.time}
          value={time || null}
          anchor={time || anchor}
          onChange={onTime}
        />
      </Field>
    </View>
  );
}
