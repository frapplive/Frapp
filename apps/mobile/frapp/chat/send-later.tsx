import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { localIsoDate } from "@repo/formatting";
import {
  SCHEDULE_COPY,
  SCHEDULE_MAX_DAYS,
  scheduleAtParts,
  scheduleParts,
  schedulePresets,
  scheduleTimeProblem,
  sendLaterPresets,
} from "@repo/hooks/scheduled-message-times";
import { size, space } from "../theme";
import { Button } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { Field } from "../ui/field";
import { type MenuEntry, MenuSheet } from "../ui/menu";
import { Sheet } from "../ui/sheet";

/** Which of Send later's two sheets is open, if either. */
export type SendLaterStep = "times" | "pick" | null;

/**
 * Send later on the phone (R15Messages: "Press and hold the arrow"): a
 * sheet of three ready times, a line, then "Pick a day and time", web's
 * menu beside Send in web's words. The ready times are counted as the sheet
 * opens (`sendLaterPresets`), on the member's own clock; "Pick a day and
 * time" opens a second sheet with the phone's two pickers.
 *
 * `onPick` schedules what the composer holds for that time: it resolves
 * once it is scheduled, and rejects with nothing more to say here, since the
 * composer says why over its box. The day and time stay open on a
 * rejection, so a time can be picked again.
 */
export function SendLaterSheets({
  step,
  onStep,
  onPick,
}: {
  step: SendLaterStep;
  onStep: (step: SendLaterStep) => void;
  onPick: (at: Date) => Promise<void>;
}) {
  return (
    <>
      <SendLaterTimes
        open={step === "times"}
        onClose={() => onStep(null)}
        onPick={(at) => void onPick(at).catch(() => undefined)}
        // The sheet closes itself as a row is pressed, then this opens the
        // second one.
        onPickOwn={() => onStep("pick")}
      />
      <Sheet
        open={step === "pick"}
        onClose={() => onStep(null)}
        title={SCHEDULE_COPY.scheduleMessage}
      >
        {/* Mounted while open, so each opening starts at tomorrow's 9. */}
        {step === "pick" ? (
          <PickTime onPick={onPick} onClose={() => onStep(null)} />
        ) : null}
      </Sheet>
    </>
  );
}

function SendLaterTimes({
  open,
  onClose,
  onPick,
  onPickOwn,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (at: Date) => void;
  onPickOwn: () => void;
}) {
  // Counted as it opens, so "In an hour" is an hour from the press.
  const [opened, setOpened] = useState<Date | null>(null);
  if (open && opened === null) setOpened(new Date());
  else if (!open && opened !== null) setOpened(null);
  const entries: MenuEntry[] = [
    ...sendLaterPresets(opened ?? new Date()).map((preset): MenuEntry => ({
      label: preset.label,
      icon: "remind",
      onSelect: () => onPick(preset.at),
    })),
    "separator",
    {
      label: SCHEDULE_COPY.pickDayAndTime,
      icon: "calendar",
      onSelect: onPickOwn,
    },
  ];
  return (
    <MenuSheet
      open={open}
      entries={entries}
      onClose={onClose}
      title={SCHEDULE_COPY.sendLater}
      label={SCHEDULE_COPY.sendLater}
    />
  );
}

/** The day `days` after `now`, as the date field reads one. */
function dayFrom(now: Date, days: number): string {
  return localIsoDate(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days),
  );
}

/**
 * A day and a time, and Schedule once together they are a time it takes
 * (`scheduleTimeProblem`, said under the time), with web's line on whose
 * clock it is.
 */
function PickTime({
  onPick,
  onClose,
}: {
  onPick: (at: Date) => Promise<void>;
  onClose: () => void;
}) {
  const [initial] = useState(() => {
    const now = new Date();
    return {
      parts: scheduleParts(schedulePresets(now)[0]!.at),
      first: dayFrom(now, 0),
      last: dayFrom(now, SCHEDULE_MAX_DAYS),
    };
  });
  const [date, setDate] = useState(initial.parts.date);
  const [time, setTime] = useState(initial.parts.time);
  const [busy, setBusy] = useState(false);
  const at = scheduleAtParts(date, time);
  const problem = scheduleTimeProblem(at, new Date());
  const schedule = () => {
    if (problem || busy) return;
    setBusy(true);
    void onPick(at)
      .then(onClose)
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  return (
    <View style={styles.form}>
      <View style={styles.fields}>
        <Field label={SCHEDULE_COPY.date}>
          <DateField
            label={SCHEDULE_COPY.date}
            value={date || null}
            min={initial.first}
            max={initial.last}
            onChange={setDate}
          />
        </Field>
        <Field label={SCHEDULE_COPY.time} error={date && time ? problem : null}>
          <TimeField
            label={SCHEDULE_COPY.time}
            value={time || null}
            anchor={time || "09:00"}
            onChange={setTime}
          />
        </Field>
      </View>
      <View style={styles.actions}>
        <Button size="base" label={SCHEDULE_COPY.cancel} onPress={onClose} />
        <Button
          size="base"
          variant="main"
          label={SCHEDULE_COPY.schedule}
          pending={busy}
          unmet={problem}
          onPress={schedule}
        />
      </View>
    </View>
  );
}

export const sendLaterStyles = StyleSheet.create({
  form: {
    gap: space[4],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: space[4] },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
const styles = sendLaterStyles;
