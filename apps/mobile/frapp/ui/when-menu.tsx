import { type ReactNode, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import {
  scheduleAtParts,
  scheduleParts,
} from "@repo/hooks/scheduled-message-times";
import { space } from "@repo/theme/phone";
import { Popover, type Box } from "@repo/ui/phone/popover";
import { Button } from "@repo/ui/phone/button";
import { DateField } from "@repo/ui/phone/date-field";
import { TimeField } from "@repo/ui/phone/time-field";
import { Field } from "@repo/ui/phone/field";
import { Menu } from "@repo/ui/phone/menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Sheet } from "@repo/ui/phone/sheet";
import { useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";

/**
 * One ready time: "Tomorrow at 9:00 AM". `at` is worked out as the row is
 * pressed, so "In 20 minutes" counts from the press.
 */
type WhenPreset = { label: string; at: () => Date };

/** Which of the two steps is open, if either. */
export type WhenStep = "times" | "pick" | null;

export type WhenWords = {
  /** What is being timed: "Send later", "Remind me". */
  title: string;
  /** The day and time's own title, where it differs: "Schedule message". */
  formTitle?: string;
  /** The row that opens a day and time of the member's own. */
  pick: string;
  day: string;
  time: string;
  /** The custom time's commit: "Schedule", "Set". */
  commit: string;
};

/** What a "when" asks: its words, its ready times and its limits. */
export type WhenTimes = {
  words: WhenWords;
  /** The ready times, labelled as the menu opens, on the member's clock. */
  presets: (now: Date) => readonly WhenPreset[];
  /** Where the day and time open. */
  start: (now: Date) => Date;
  /** The first and last day that can be picked, as `YYYY-MM-DD`. */
  days: (now: Date) => { first: string; last: string };
  /**
   * Why a time can't be taken, said under it; null when it can. An empty
   * day or time arrives as an invalid date.
   */
  problem: (at: Date, now: Date) => string | null;
  /** The same in a few words: the grey commit's hover word. */
  word: (at: Date, now: Date) => string | null;
};

/** Takes the time: a promise that rejects keeps the day and time open. */
type OnPick = (at: Date) => Promise<void> | void;

/**
 * The ready times as a menu's rows, a line, then the row to a day and time of
 * the member's own (`onOwn`). `opened` is when the menu opened, so "In an
 * hour" is an hour from the press.
 */
export function whenEntries({
  times: { words, presets },
  opened,
  onPick,
  onOwn,
}: {
  times: WhenTimes;
  opened: Date;
  onPick: OnPick;
  onOwn: () => void;
}): MenuEntry[] {
  return [
    ...presets(opened).map((preset): MenuEntry => ({
      label: preset.label,
      track: "when-menu: preset label",
      icon: "remind",
      onSelect: () =>
        void Promise.resolve(onPick(preset.at())).catch(() => undefined),
    })),
    "separator",
    {
      label: words.pick,
      track: "when-menu: pick",
      icon: "calendar",
      onSelect: onOwn,
    },
  ];
}

/**
 * Picking when (#8284), beside the control that asks (the composer's Send): a
 * few ready times, a line, then "Pick a day and time", which opens the
 * phone's day and time pickers in the same place, a bubble, never a sheet
 * (Paul, 2026-12-11: picking a time "should NOT be a sheet. It should show up
 * next to the time"). Whoever takes the time says in the error toast why it
 * can't be; another can then be picked.
 */
export function WhenMenu({
  step,
  onStep,
  beside,
  times,
  onPick,
}: {
  step: WhenStep;
  onStep: (step: WhenStep) => void;
  /** The control it opens beside, once it is measured. */
  beside: Box | null;
  times: WhenTimes;
  onPick: OnPick;
}) {
  const { words } = times;
  const frame = useWindowDimensions();
  // Counted as it opens, so "In an hour" is an hour from the press.
  const [opened, setOpened] = useState<Date | null>(null);
  if (step === "times" && opened === null) setOpened(new Date());
  else if (step !== "times" && opened !== null) setOpened(null);
  const close = () => onStep(null);
  if (!beside) return null;
  // The menu stands over its control when the control is low on the screen
  // (the composer's Send), under it otherwise, its corner at the control's.
  const above = beside.y > frame.height / 2;
  return (
    <>
      <Menu
        at={
          step === "times"
            ? {
                x: beside.x + beside.width,
                y: above
                  ? beside.y - space[2]
                  : beside.y + beside.height + space[2],
              }
            : null
        }
        side={above ? "above" : "below"}
        entries={whenEntries({
          times,
          opened: opened ?? new Date(),
          onPick,
          onOwn: () => onStep("pick"),
        })}
        onClose={close}
        label={words.title}
      />
      {step === "pick" ? (
        // Mounted while open, so each opening starts from `start`.
        <WhenForm
          times={times}
          onPick={onPick}
          onClose={close}
          render={(fields, commit) => (
            <Popover
              at={beside}
              label={words.formTitle ?? words.title}
              // Nothing is taken until the commit, so leaving asks first,
              // as a sheet does.
              onClose={commit.leave}
            >
              <View style={styles.bubble}>
                {fields}
                <View style={styles.commit}>
                  <Button
                    variant="main"
                    label={words.commit}
                    track="When commit"
                    pending={commit.pending}
                    unmet={commit.unmet}
                    onPress={commit.onPress}
                  />
                </View>
              </View>
            </Popover>
          )}
        />
      ) : null}
    </>
  );
}

/**
 * A day and time of the member's own where what asked is gone: a row of a
 * menu that has closed (a message's Remind me). It is filled in like any
 * form, from the bar.
 */
export function WhenSheet({
  open,
  times,
  onPick,
  onClose,
}: {
  open: boolean;
  times: WhenTimes;
  onPick: OnPick;
  onClose: () => void;
}) {
  const { words } = times;
  return open ? (
    <WhenForm
      times={times}
      onPick={onPick}
      onClose={onClose}
      render={(fields, commit) => (
        <Sheet
          track="when-menu: form title"
          open
          onClose={onClose}
          title={words.formTitle ?? words.title}
          changed={commit.changed}
          commit={{
            label: words.commit,
            track: "when-menu: words commit",
            pending: commit.pending,
            unmet: commit.unmet,
            onPress: commit.onPress,
          }}
        >
          {fields}
        </Sheet>
      )}
    />
  ) : null;
}

type Commit = {
  /** Leaves, asking first when a day or time was changed. */
  leave: () => void;
  pending: boolean;
  unmet: string | null;
  changed: boolean;
  onPress: () => void;
};

/** A day and a time of the member's own, and why one can't be taken. */
function WhenForm({
  times: { words, start, days, problem, word },
  onPick,
  onClose,
  render,
}: {
  times: WhenTimes;
  onPick: OnPick;
  onClose: () => void;
  render: (fields: ReactNode, commit: Commit) => ReactNode;
}) {
  const [initial] = useState(() => {
    const now = new Date();
    return { parts: scheduleParts(start(now)), ...days(now) };
  });
  const [date, setDate] = useState(initial.parts.date);
  const [time, setTime] = useState(initial.parts.time);
  const [busy, setBusy] = useState(false);
  // Drawn again when a press finds the time has passed since the last draw.
  const [, redraw] = useState(0);
  const at = scheduleAtParts(date, time);
  const now = new Date();
  const found = problem(at, now);
  const take = () => {
    if (busy) return;
    // Counted again as it is pressed: the form may have stood open a while.
    if (problem(at, new Date())) {
      redraw((count) => count + 1);
      return;
    }
    setBusy(true);
    void Promise.resolve(onPick(at))
      .then(onClose)
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  const fields = (
    <View style={styles.form}>
      <WhenFields
        words={words}
        date={date}
        time={time}
        first={initial.first}
        last={initial.last}
        anchor={initial.parts.time}
        problem={found}
        onDate={setDate}
        onTime={setTime}
      />
    </View>
  );
  const changed = date !== initial.parts.date || time !== initial.parts.time;
  const guard = useUnsavedGuard({ changed });
  return (
    <>
      {render(fields, {
        leave: () => guard.attempt(onClose),
        pending: busy,
        unmet: found ? word(at, now) : null,
        changed,
        onPress: take,
      })}
      {guard.dialog}
    </>
  );
}

/**
 * A day and a time side by side, with why that time can't be taken said
 * under the time once both are set: the pair every "when" uses, Send
 * later, Remind me and a scheduled message's edit.
 */
export function WhenFields({
  words,
  date,
  time,
  first,
  last,
  anchor,
  problem,
  onDate,
  onTime,
}: {
  words: Pick<WhenWords, "day" | "time">;
  /** `YYYY-MM-DD`, or "" for none yet. */
  date: string;
  /** `HH:MM`, or "" for none yet. */
  time: string;
  first: string;
  last: string;
  /** Where the time's wheel opens while there is no time. */
  anchor: string;
  problem: string | null;
  onDate: (date: string) => void;
  onTime: (time: string) => void;
}) {
  return (
    <View style={styles.fields}>
      <Field label={words.day}>
        <DateField
          label={words.day}
          value={date || null}
          min={first}
          max={last}
          onChange={onDate}
        />
      </Field>
      <Field label={words.time} error={date && time ? problem : null}>
        <TimeField
          label={words.time}
          value={time || null}
          anchor={time || anchor}
          onChange={onTime}
        />
      </Field>
    </View>
  );
}

/** The form a "when" sits in, with its other fields: gaps only. */
export const whenStyles = StyleSheet.create({
  form: { gap: space[4], paddingBottom: space[2] },
});

const styles = StyleSheet.create({
  bubble: { gap: space[3], padding: space[1.5] },
  commit: { alignItems: "flex-end" },
  form: whenStyles.form,
  fields: { flexDirection: "row", flexWrap: "wrap", gap: space[4] },
});
