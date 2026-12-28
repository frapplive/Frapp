import { type ReactNode, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import {
  type OnWhen,
  useWhenForm,
  whenEntries,
  type WhenTimes,
} from "@repo/hooks/when-times";
import { space } from "@repo/theme/phone";
import { Popover, type Box } from "@repo/ui/phone/popover";
import { Button } from "@repo/ui/phone/button";
import { DayAndTime } from "@repo/ui/phone/day-and-time";
import { Menu } from "@repo/ui/phone/menu";
import { Sheet } from "@repo/ui/phone/sheet";
import { useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";

/** Which of the two steps is open, if either. */
export type WhenStep = "times" | "pick" | null;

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
  onPick: OnWhen;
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
  onPick: OnWhen;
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
  times,
  onPick,
  onClose,
  render,
}: {
  times: WhenTimes;
  onPick: OnWhen;
  onClose: () => void;
  render: (fields: ReactNode, commit: Commit) => ReactNode;
}) {
  const form = useWhenForm({ times, onPick, onDone: onClose });
  const { changed, pending, unmet, take } = form;
  const guard = useUnsavedGuard({ changed });
  return (
    <>
      {render(
        <View style={styles.form}>
          <DayAndTime {...form.fields} />
        </View>,
        {
          leave: () => guard.attempt(onClose),
          pending,
          unmet,
          changed,
          onPress: take,
        },
      )}
      {guard.dialog}
    </>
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
});
