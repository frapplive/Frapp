import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { addIsoDays, localIsoDate } from "@repo/formatting";
import {
  SCHEDULE_COPY,
  SCHEDULE_MAX_DAYS,
  scheduleAtParts,
  scheduleParts,
  schedulePresets,
  scheduleTimeProblem,
  scheduleTimeWord,
  sendLaterPresets,
} from "@repo/hooks/scheduled-message-times";
import { color, size, space, text } from "../theme";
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
 * once it is scheduled, and rejects with why it didn't (`SendLaterRefused`),
 * which the composer says over its box. The day and time's sheet covers
 * that line, so it says the same inside itself, and stays open on a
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
      first: localIsoDate(now),
      last: addIsoDays(localIsoDate(now), SCHEDULE_MAX_DAYS),
    };
  });
  const [date, setDate] = useState(initial.parts.date);
  const [time, setTime] = useState(initial.parts.time);
  const [busy, setBusy] = useState(false);
  // Why the last Schedule didn't go, said here over the composer's line,
  // which the sheet covers.
  const [refused, setRefused] = useState<string | null>(null);
  const at = scheduleAtParts(date, time);
  const problem = scheduleTimeProblem(at, new Date());
  const schedule = () => {
    if (problem || busy) return;
    setBusy(true);
    setRefused(null);
    void onPick(at)
      .then(onClose)
      .catch((error: unknown) =>
        setRefused(
          error instanceof Error && error.message
            ? error.message
            : SCHEDULE_COPY.failed,
        ),
      )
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
      {refused ? (
        <Text accessibilityRole="alert" style={refusedStyle.line}>
          {refused}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button size="base" label={SCHEDULE_COPY.cancel} onPress={onClose} />
        <Button
          size="base"
          variant="main"
          label={SCHEDULE_COPY.schedule}
          pending={busy}
          unmet={problem ? scheduleTimeWord(at, new Date()) : null}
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
const refusedStyle = StyleSheet.create({
  line: { ...text("meta"), color: color.bad },
});
