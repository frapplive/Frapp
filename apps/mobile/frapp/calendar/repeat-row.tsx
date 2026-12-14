import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  REPEAT_PANEL_WORDS,
  repeatDayChips,
  repeatEndChoices,
  repeatMenuChoices,
  repeatMonthly,
  repeatPanel,
  repeatPanelCaption,
  repeatPanelSummary,
  repeatUnitChoices,
  type RepeatOwner,
} from "@repo/chat-core/repeat-panel";
import type { RepeatDraft, RepeatEditSeries } from "@repo/validation";
import { color, space, text } from "../theme";
import { Chip } from "../ui/chip";
import { DateField } from "../ui/date-field";
import { TextField } from "../ui/field";
import { Picker, PickerList } from "../ui/picker";
import { LinkButton } from "../ui/section-header";
import { Choice } from "../ui/segments";
import { PickRow } from "./form-rows";

/**
 * Repeats on the phone (#7976): a pick row that says how it repeats ("Does
 * not repeat", "Every week on Sunday") and opens a small menu right under
 * itself, as Apple Calendar's and Google Calendar's Repeat do: the common
 * repeats written out, then Custom, which grows the same bubble into the
 * whole panel (Every N weeks, the days, how it ends). Never a sheet holding
 * another dropdown (Paul, 2026-12-14). Web's `calendar/repeat-picker.tsx`
 * opens the same menu and panel under its pill; the lines are
 * `repeatMenuChoices` and each press is `@repo/chat-core/repeat-panel`, so
 * the two can't drift.
 */
export function RepeatRow({
  owner,
  draft,
  start,
  series,
  onChange,
  label,
  startOpen,
}: {
  owner: RepeatOwner;
  draft: RepeatDraft;
  /** The first event or the task's due, for the weekday and day of month. */
  start: Date;
  /** On an edit, the series a change applies to. */
  series?: RepeatEditSeries;
  onChange: (draft: RepeatDraft) => void;
  label: string;
  startOpen?: boolean;
}) {
  const [custom, setCustom] = useState(false);
  const repeats = draft.preset !== "NONE";
  const lines = repeatMenuChoices(owner, draft, start, series);
  return (
    <PickRow
      title={label}
      value={repeatPanelSummary(owner, draft, start, series)}
      accent={repeats}
      startOpen={startOpen}
      onClose={() => setCustom(false)}
    >
      {(close) =>
        custom ? (
          <RepeatPanel
            owner={owner}
            draft={draft}
            start={start}
            series={series}
            onChange={onChange}
            onStop={() => {
              onChange(repeatPanel.unit(draft, "NONE"));
              setCustom(false);
              close();
            }}
          />
        ) : (
          <PickerList
            beside
            value={lines.find((line) => line.on)?.key ?? null}
            options={lines.map((line) => ({
              value: line.key,
              label: line.label,
            }))}
            onPick={(key) => {
              const line = lines.find((each) => each.key === key);
              if (!line) return;
              if (key === "CUSTOM") {
                // Custom opens the panel on what the form holds, or on a
                // weekly repeat when it doesn't repeat yet.
                if (!repeats) onChange(repeatPanel.unit(draft, "WEEKLY"));
                setCustom(true);
                return;
              }
              if (line.draft !== draft) onChange(line.draft);
              close();
            }}
          />
        )
      }
    </PickRow>
  );
}

/** The whole panel, under Custom, in web's order. */
export function RepeatPanel({
  owner,
  draft,
  start,
  series,
  onChange,
  onStop,
}: {
  owner: RepeatOwner;
  draft: RepeatDraft;
  start: Date;
  series?: RepeatEditSeries;
  onChange: (draft: RepeatDraft) => void;
  onStop: () => void;
}) {
  const repeats = draft.preset !== "NONE";
  const caption = repeats
    ? repeatPanelCaption(owner, draft, start, series)
    : null;
  const monthly =
    draft.preset === "MONTHLY" ? repeatMonthly(draft, start) : null;
  return (
    <View style={styles.panel}>
      <View style={styles.line}>
        {repeats ? (
          <>
            <Text style={styles.words}>{REPEAT_PANEL_WORDS.every}</Text>
            <View style={styles.small}>
              <TextField
                size="base"
                keyboardType="number-pad"
                accessibilityLabel={REPEAT_PANEL_WORDS.everyLabel}
                value={draft.intervalInput}
                maxLength={3}
                onChangeText={(value) =>
                  onChange(repeatPanel.interval(draft, value))
                }
              />
            </View>
          </>
        ) : null}
        <Picker
          size="chip"
          label={REPEAT_PANEL_WORDS.unit}
          value={draft.preset}
          options={repeatUnitChoices(draft.intervalInput)}
          onChange={(preset) => onChange(repeatPanel.unit(draft, preset))}
        />
      </View>
      {draft.preset === "WEEKLY" ? (
        <View
          accessibilityRole="list"
          accessibilityLabel={REPEAT_PANEL_WORDS.on}
          style={styles.chips}
        >
          {repeatDayChips(draft, start).map((chip) => (
            <Chip
              key={chip.day}
              label={chip.label}
              pressed={chip.on}
              onPress={() => onChange(repeatPanel.day(draft, chip.day, start))}
            />
          ))}
        </View>
      ) : null}
      {monthly && monthly.choices.length > 1 ? (
        <Choice
          label={REPEAT_PANEL_WORDS.on}
          value={monthly.picked}
          options={monthly.choices.map((choice) => ({
            value: choice.by,
            label: choice.label,
          }))}
          onChange={(by) => onChange(repeatPanel.monthly(draft, by))}
        />
      ) : null}
      {repeats ? (
        <View style={styles.line}>
          <Text style={styles.words}>{REPEAT_PANEL_WORDS.ends}</Text>
          <Picker
            size="chip"
            label={REPEAT_PANEL_WORDS.ends}
            value={draft.endKind}
            options={repeatEndChoices(owner)}
            onChange={(endKind) =>
              onChange(repeatPanel.end(draft, endKind, start))
            }
          />
          {draft.endKind === "until" ? (
            <DateField
              size="chip"
              label={REPEAT_PANEL_WORDS.endsOn}
              value={draft.until || null}
              onChange={(until) => onChange(repeatPanel.until(draft, until))}
            />
          ) : null}
          {draft.endKind === "count" ? (
            <>
              <View style={styles.small}>
                <TextField
                  size="base"
                  keyboardType="number-pad"
                  accessibilityLabel={REPEAT_PANEL_WORDS.endsAfter}
                  value={draft.countInput}
                  maxLength={3}
                  onChangeText={(value) =>
                    onChange(repeatPanel.count(draft, value))
                  }
                />
              </View>
              <Text style={styles.words}>
                {REPEAT_PANEL_WORDS.times(owner)}
              </Text>
            </>
          ) : null}
        </View>
      ) : null}
      {caption ? (
        <Text
          accessibilityRole={caption.problem ? "alert" : undefined}
          style={[styles.caption, caption.problem && styles.captionProblem]}
        >
          {caption.text}
        </Text>
      ) : null}
      {repeats ? (
        <View style={styles.stop}>
          <LinkButton label={REPEAT_PANEL_WORDS.stop} onPress={onStop} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[3], padding: space[1.5] },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2],
  },
  words: { ...text("label"), color: color.textMuted },
  small: { width: space[16] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[1.5] },
  caption: { ...text("meta"), color: color.textMuted },
  captionProblem: { color: color.bad },
  stop: { alignSelf: "flex-start" },
});
