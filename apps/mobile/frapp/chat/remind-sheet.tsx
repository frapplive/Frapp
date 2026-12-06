import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { localIsoDate } from "@repo/formatting";
import {
  customReminderProblem,
  MESSAGE_REMINDER_MAX_AHEAD_DAYS,
  MESSAGE_REMINDER_PRESETS,
  messageReminderPresetTime,
  reminderEntryToDate,
} from "@repo/hooks/use-message-reminders";
import {
  CONTROL_WORDS,
  MESSAGE_MENU_WORDS,
  REMINDER_WORDS,
} from "@repo/validation";
import { size, space } from "../theme";
import { Button } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { Field } from "../ui/field";
import { type MenuEntry, MenuSheet } from "../ui/menu";
import { Sheet } from "../ui/sheet";

/**
 * When to be reminded of a message, on the phone (#7038): the times web's
 * menu opens beside Remind me (`MESSAGE_REMINDER_PRESETS`, then "Pick a day
 * and time" under a line), as a sheet of their own, because a phone's menu
 * has no submenu (a conversation's Notifications does the same). A time is
 * worked out as it is pressed, never when the sheet opens.
 */
export function RemindTimesSheet({
  open,
  onClose,
  onRemind,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  /** Reminds at a preset's time. */
  onRemind: (at: Date) => void;
  /** Opens the day and time of the member's own. */
  onPick: () => void;
}) {
  const entries: MenuEntry[] = [
    ...MESSAGE_REMINDER_PRESETS.map(
      (preset): MenuEntry => ({
        label: preset.label,
        icon: "remind",
        onSelect: () => onRemind(messageReminderPresetTime(preset.id)),
      }),
    ),
    "separator",
    {
      label: MESSAGE_MENU_WORDS.remindPick,
      icon: "calendar",
      onSelect: onPick,
    },
  ];
  return (
    <MenuSheet
      open={open}
      entries={entries}
      onClose={onClose}
      title={REMINDER_WORDS.title}
      label={REMINDER_WORDS.title}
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
 * Remind me, at a day and time of your own (web's `RemindDialog`, R6Menu's
 * "Pick a day and time"), as a sheet with the phone's two pickers. It opens
 * on tomorrow at 9:00 AM, where the Tomorrow preset lands. A time that has
 * passed, or one more than a year out, is said under the fields when Set is
 * pressed, in today's words (`customReminderProblem`).
 */
export function RemindSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (at: Date) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={REMINDER_WORDS.title}>
      {/* Mounted while open, so each opening starts from tomorrow morning. */}
      {open ? <RemindForm onClose={onClose} onPick={onPick} /> : null}
    </Sheet>
  );
}

function RemindForm({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (at: Date) => void;
}) {
  const [opened] = useState(() => new Date());
  const [day, setDay] = useState<string | null>(() => dayFrom(opened, 1));
  const [time, setTime] = useState<string | null>("09:00");
  const [problem, setProblem] = useState<string | null>(null);
  const set = () => {
    const at = day && time ? reminderEntryToDate(`${day}T${time}`) : null;
    if (!at) return;
    const found = customReminderProblem(at, new Date());
    if (found) setProblem(found);
    else onPick(at);
  };
  return (
    <View style={styles.form}>
      <View style={styles.fields}>
        <Field label={REMINDER_WORDS.day} error={problem}>
          <DateField
            label={REMINDER_WORDS.day}
            value={day}
            min={dayFrom(opened, 0)}
            max={dayFrom(opened, MESSAGE_REMINDER_MAX_AHEAD_DAYS)}
            onChange={(next) => {
              setProblem(null);
              setDay(next || null);
            }}
          />
        </Field>
        <Field label={REMINDER_WORDS.time}>
          <TimeField
            label={REMINDER_WORDS.time}
            value={time}
            anchor={time ?? "09:00"}
            onChange={(next) => {
              setProblem(null);
              setTime(next || null);
            }}
          />
        </Field>
      </View>
      <View style={styles.actions}>
        <Button size="base" label={CONTROL_WORDS.cancel} onPress={onClose} />
        <Button
          size="base"
          variant="main"
          label={REMINDER_WORDS.set}
          unmet={day && time ? null : REMINDER_WORDS.needsBoth}
          onPress={set}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: space[4],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  fields: { flexDirection: "row", flexWrap: "wrap", gap: space[4] },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
