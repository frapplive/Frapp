import { type ReactNode, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import {
  scheduleAtParts,
  scheduleParts,
} from "@repo/hooks/scheduled-message-times";
import { color, space, text } from "../theme";
import { Beside, type Box } from "./beside";
import { Button } from "./button";
import { DateField, TimeField } from "./date-field";
import { Field } from "./field";
import { Menu, type MenuEntry, MenuSheet } from "./menu";
import { Sheet } from "./sheet";
import { useUnsavedGuard } from "./unsaved-guard";

/**
 * One ready time: "Tomorrow at 9:00 AM". `at` is worked out as the row is
 * pressed, so "In 20 minutes" counts from the press.
 */
export type WhenPreset = { label: string; at: () => Date };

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
  /**
   * Said when taking the time failed and gave no reason of its own; only
   * where `onPick` can reject.
   */
  failed?: string;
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

type WhenMenuProps = {
  step: WhenStep;
  onStep: (step: WhenStep) => void;
  /**
   * The control it opens beside (the composer's Send). Null where the
   * control is gone once pressed (a row of a sheet that closes): then the
   * times are a short sheet and the day and time a form sheet.
   */
  beside: Box | null;
  times: WhenTimes;
  /**
   * Takes the time. A promise that rejects keeps the day and time open
   * with its message, so another time can be picked.
   */
  onPick: (at: Date) => Promise<void> | void;
};

/**
 * Picking when (#8284): a few ready times, a line, then "Pick a day and
 * time", which opens the phone's day and time pickers. One home for every
 * "when" the phone asks of a member: Send later and Remind me.
 *
 * Beside its control it is a menu that grows from the control, and the day
 * and time grow in the same place, a bubble, never a second sheet stacked
 * on the first (Paul, 2026-12-11: picking a time "should NOT be a sheet. It
 * should show up next to the time"). Opened from a sheet's row, whose sheet
 * closes as it is pressed, it is a short sheet, then a form sheet.
 */
export function WhenMenu({
  step,
  onStep,
  beside,
  times,
  onPick,
}: WhenMenuProps) {
  const { words, presets } = times;
  const frame = useWindowDimensions();
  // Counted as it opens, so "In an hour" is an hour from the press.
  const [opened, setOpened] = useState<Date | null>(null);
  if (step === "times" && opened === null) setOpened(new Date());
  else if (step !== "times" && opened !== null) setOpened(null);
  const close = () => onStep(null);
  const entries: MenuEntry[] = [
    ...presets(opened ?? new Date()).map((preset): MenuEntry => ({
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
      onSelect: () => onStep("pick"),
    },
  ];
  // The menu stands over its control when the control is low on the screen
  // (the composer's Send), under it otherwise, its corner at the control's.
  const above = beside !== null && beside.y > frame.height / 2;
  const form =
    step === "pick" ? (
      // Mounted while open, so each opening starts from `start`.
      <WhenForm
        times={times}
        onPick={onPick}
        onClose={close}
        render={(fields, commit) =>
          beside ? (
            <Beside
              at={beside}
              label={words.formTitle ?? words.title}
              // Nothing is taken until the commit, so leaving asks first,
              // as the sheet below does.
              onClose={commit.leave}
            >
              <View style={styles.bubble}>
                {fields}
                <View style={styles.commit}>
                  <Button
                    variant="main"
                    size="base"
                    label={words.commit}
                    track="When commit"
                    pending={commit.pending}
                    unmet={commit.unmet}
                    onPress={commit.onPress}
                  />
                </View>
              </View>
            </Beside>
          ) : (
            <Sheet
              track="when-menu: form title"
              open
              onClose={close}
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
          )
        }
      />
    ) : null;
  return (
    <>
      {beside ? (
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
          entries={entries}
          onClose={close}
          label={words.title}
        />
      ) : (
        <MenuSheet
          track="when-menu: words title"
          open={step === "times"}
          entries={entries}
          onClose={close}
          title={words.title}
          label={words.title}
        />
      )}
      {form}
    </>
  );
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
}: Pick<WhenMenuProps, "times" | "onPick"> & {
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
  // Why the last try didn't go: the owner's refusal, said here, where the
  // form stays open so another time can be picked.
  const [refused, setRefused] = useState<string | null>(null);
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
    setRefused(null);
    void Promise.resolve(onPick(at))
      .then(onClose)
      .catch((error: unknown) =>
        setRefused(
          error instanceof Error && error.message
            ? error.message
            : (words.failed ?? null),
        ),
      )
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
        onDate={(next) => {
          setRefused(null);
          setDate(next);
        }}
        onTime={(next) => {
          setRefused(null);
          setTime(next);
        }}
      />
      {refused ? (
        <Text accessibilityRole="alert" style={styles.refused}>
          {refused}
        </Text>
      ) : null}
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
  refused: { ...text("meta"), color: color.bad },
});
